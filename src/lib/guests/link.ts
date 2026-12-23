import { createHash, randomBytes } from "node:crypto";
import type { Participant, Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { audit, isUniqueViolation, type Tx } from "@/lib/booking/common";
import { normalizeName } from "./parse";
import type { TelegramUser } from "@/lib/telegram/init-data";

/**
 * Привязка человека из списка к аккаунту Telegram.
 *  - персональная ссылка + username совпал (или в списке его нет) → LINKED;
 *  - ссылку открыл другой username → VERIFICATION_REQUIRED, решает организатор;
 *  - без ссылки, но username из списка точно совпал → LINKED: username в Telegram уникален и подписан самим Telegram;
 *  - совпали только имя и фамилия → VERIFICATION_REQUIRED: имя в Telegram любой меняет сам, решает организатор.
 * Пока не LINKED, результат Тайного друга не отдаётся.
 */
export const INVITE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export const INVITE_PREFIX = "inv_";
const TOKEN_RE = /^[A-Za-z0-9_-]{22}$/;

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createInvitation(participantId: number, db: Tx | typeof prisma = prisma): Promise<string> {
  const token = randomBytes(16).toString("base64url");
  await db.invitation.create({ data: { participantId, tokenHash: hash(token), expiresAt: new Date(Date.now() + INVITE_TTL_MS) } });
  return token;
}

export function inviteUrl(token: string): string {
  return `https://t.me/${process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? ""}/seats?startapp=${INVITE_PREFIX}${token}`;
}

const telegramFields = (u: TelegramUser) => ({
  telegramId: BigInt(u.id),
  telegramUsername: u.username?.toLowerCase() ?? null,
  telegramName: [u.first_name, u.last_name].filter(Boolean).join(" ").slice(0, 100) || null,
});

export type RedeemResult = "linked" | "verification" | "invalid" | "expired" | "used" | "already_linked";

export async function redeemInvitation(token: string, user: TelegramUser): Promise<RedeemResult> {
  if (!TOKEN_RE.test(token)) return "invalid";
  try {
    return await prisma.$transaction(async (tx): Promise<RedeemResult> => {
      // Блокировка строки: два одновременных открытия одной ссылки не пройдут оба
      const [inv] = await tx.$queryRaw<{ id: number; participantId: number; expiresAt: Date; usedAt: Date | null; usedBy: bigint | null }[]>`
        SELECT "id", "participantId", "expiresAt", "usedAt", "usedBy" FROM "Invitation" WHERE "tokenHash" = ${hash(token)} FOR UPDATE`;
      if (!inv) return "invalid";
      const me = BigInt(user.id);
      const p = await tx.participant.findUniqueOrThrow({ where: { id: inv.participantId } });
      // Повторное открытие своей же ссылки — не ошибка
      if (inv.usedBy === me && p.telegramId === me) return p.link === "LINKED" ? "linked" : "verification";
      if (inv.usedAt) return "used";
      if (inv.expiresAt < new Date()) return "expired";
      if (p.link === "LINKED") return p.telegramId === me ? "linked" : "used";

      const mine = await tx.participant.findUnique({ where: { telegramId: me } });
      if (mine && mine.id !== p.id) {
        if (mine.link === "LINKED") return "already_linked";
        await tx.participant.update({ where: { id: mine.id }, data: { telegramId: null, telegramUsername: null, telegramName: null, link: "UNLINKED" } });
      }
      const matches = !p.reviewReason && (!p.username || p.username === user.username?.toLowerCase());
      await tx.participant.update({
        where: { id: p.id },
        data: { ...telegramFields(user), link: matches ? "LINKED" : "VERIFICATION_REQUIRED", invite: "ACCEPTED" },
      });
      const used = { usedAt: new Date(), usedBy: me };
      await tx.invitation.update({ where: { id: inv.id }, data: used });
      // остальные выданные ссылки этого человека больше не действуют
      if (matches) await tx.invitation.updateMany({ where: { participantId: p.id, usedAt: null }, data: { usedAt: used.usedAt } });
      return matches ? "linked" : "verification";
    });
  } catch (e) {
    if (isUniqueViolation(e)) return "already_linked";
    throw e;
  }
}

/** Привязать аккаунт к человеку из списка. null — его уже занял кто-то подтверждённый. */
async function attach(user: TelegramUser, id: number, where: Prisma.ParticipantWhereInput, link: "LINKED" | "VERIFICATION_REQUIRED"): Promise<Participant | null> {
  const telegramId = BigInt(user.id);
  try {
    const { count } = await prisma.participant.updateMany({
      where: { id, ...where },
      data: { ...telegramFields(user), link, ...(link === "LINKED" ? { invite: "ACCEPTED" as const } : {}) },
    });
    if (count && link === "LINKED") await prisma.invitation.updateMany({ where: { participantId: id, usedAt: null }, data: { usedAt: new Date() } });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e; // параллельный запрос успел раньше
  }
  return prisma.participant.findUnique({ where: { telegramId } });
}

/** Участник этого аккаунта. Новый аккаунт узнаём по username из списка: совпал точно — привязан сразу. */
export async function findOrClaim(user: TelegramUser): Promise<Participant | null> {
  const mine = await prisma.participant.findUnique({ where: { telegramId: BigInt(user.id) } });
  const username = user.username?.toLowerCase();
  if (!username || mine?.link === "LINKED") return mine;
  // чужая неподтверждённая заявка (например, по имени) и пометка «Проверить» владельцу username не мешают
  const matches = await prisma.participant.findMany({ where: { username, link: { not: "LINKED" } }, take: 2 });
  if (matches.length !== 1) return mine;
  const [p] = matches;
  // раньше приняли за другого по имени — та заявка снимается
  if (mine && mine.id !== p.id)
    await prisma.participant.updateMany({
      where: { id: mine.id, telegramId: mine.telegramId, link: "VERIFICATION_REQUIRED" },
      data: { telegramId: null, telegramUsername: null, telegramName: null, link: "UNLINKED" },
    });
  return attach(user, p.id, { username, link: { not: "LINKED" } }, "LINKED");
}

/** «Иван Иванов» и «Иванов Иван» — одно и то же. Одного слова мало. */
const nameKey = (name: string) => {
  const words = normalizeName(name).split(" ").filter(Boolean);
  return words.length < 2 ? null : words.sort().join(" ");
};

/**
 * Заявка по имени и фамилии: из брони, а если её нет — из Telegram. Вызывать только для участников канала.
 * Это лишь подсказка организатору: до подтверждения результата человек не видит.
 */
export async function claimByName(user: TelegramUser): Promise<boolean> {
  const booked = await prisma.user.findUnique({ where: { telegramId: BigInt(user.id) } });
  const keys = [booked && `${booked.firstName} ${booked.lastName}`, `${user.first_name ?? ""} ${user.last_name ?? ""}`].map((n) => n && nameKey(n)).filter((k) => !!k);
  if (!keys.length) return false;
  const people = await prisma.participant.findMany({ select: { id: true, fullName: true, telegramId: true } });
  for (const key of keys) {
    const same = people.filter((p) => nameKey(p.fullName) === key);
    if (same.length !== 1 || same[0].telegramId) continue; // тёзки или уже занято — не угадываем
    return !!(await attach(user, same[0].id, { telegramId: null }, "VERIFICATION_REQUIRED"));
  }
  return false;
}

export async function confirmLink(adminId: number, id: number) {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.participant.updateMany({
      where: { id, link: "VERIFICATION_REQUIRED", telegramId: { not: null } },
      data: { link: "LINKED", invite: "ACCEPTED" },
    });
    if (!count) return { ok: false, error: "not_found" } as const;
    await tx.invitation.updateMany({ where: { participantId: id, usedAt: null }, data: { usedAt: new Date() } });
    await audit(tx, adminId, "confirm_link", { participantId: id });
    return { ok: true } as const;
  });
}

/** Подтвердить разом всех, у кого username из Telegram точно совпал со списком. */
export async function confirmMatchingLinks(adminId: number) {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.participant.findMany({ where: { link: "VERIFICATION_REQUIRED", username: { not: null }, reviewReason: null } });
    const ids = rows.filter((r) => r.username === r.telegramUsername && r.telegramId).map((r) => r.id);
    await tx.participant.updateMany({ where: { id: { in: ids } }, data: { link: "LINKED", invite: "ACCEPTED" } });
    await tx.invitation.updateMany({ where: { participantId: { in: ids }, usedAt: null }, data: { usedAt: new Date() } });
    await audit(tx, adminId, "confirm_matching_links", { count: ids.length });
    return { ok: true, count: ids.length } as const;
  });
}

export async function unlink(adminId: number, id: number) {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.participant.updateMany({
      where: { id },
      data: { telegramId: null, telegramUsername: null, telegramName: null, link: "UNLINKED", invite: "NOT_SENT" },
    });
    if (!count) return { ok: false, error: "not_found" } as const;
    await tx.invitation.updateMany({ where: { participantId: id, usedAt: null }, data: { usedAt: new Date() } });
    await audit(tx, adminId, "unlink", { participantId: id });
    return { ok: true } as const;
  });
}

/** Новая ссылка для ручной отправки. Показывается администратору один раз. */
export async function issueInvite(adminId: number, id: number) {
  return prisma.$transaction(async (tx) => {
    const p = await tx.participant.findUnique({ where: { id } });
    if (!p) return { ok: false, error: "not_found" } as const;
    if (p.link === "LINKED") return { ok: false, error: "already_linked" } as const;
    if (p.optedOut) return { ok: false, error: "opted_out" } as const;
    const url = inviteUrl(await createInvitation(id, tx));
    await audit(tx, adminId, "issue_invite", { participantId: id });
    return { ok: true, url, username: p.username, phone: p.phone, name: p.fullName } as const;
  });
}
