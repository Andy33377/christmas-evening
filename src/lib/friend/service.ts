import { prisma } from "@/lib/db";
import { audit, type Tx } from "@/lib/booking/common";
import { lockFriend } from "@/lib/guests/service";
import { findOrClaim } from "@/lib/guests/link";
import type { TelegramUser } from "@/lib/telegram/init-data";
import { draw, isValidDraw, shuffle } from "./draw";

const PLAYING = { registration: "CONFIRMED", game: "PARTICIPATING" } as const;
const ACTIVE = { status: { in: ["GENERATED", "PUBLISHED"] as ("GENERATED" | "PUBLISHED")[] } };

const playerIds = async (tx: Tx) => (await tx.participant.findMany({ where: PLAYING, select: { id: true }, orderBy: { id: "asc" } })).map((p) => p.id);
const activeRound = (tx: Tx) => tx.secretFriendRound.findFirst({ where: ACTIVE, include: { assignments: true } });

type Fail<E extends string> = { ok: false; error: E };

/** Предварительная жеребьёвка. Повторный запуск до публикации заменяет предыдущий черновик. */
export async function generateRound(adminId: number): Promise<{ ok: true; count: number } | Fail<"published" | "too_few" | "impossible">> {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    const current = await activeRound(tx);
    if (current?.status === "PUBLISHED") return { ok: false, error: "published" } as const;
    const [ids, exclusions] = [await playerIds(tx), await tx.secretFriendExclusion.findMany()];
    if (ids.length < 2) return { ok: false, error: "too_few" } as const;
    const pairs = draw(ids, exclusions);
    if (!pairs) return { ok: false, error: "impossible" } as const;
    if (!isValidDraw(ids, pairs, exclusions)) throw new Error("draw invariant violated");
    if (current) await tx.secretFriendRound.delete({ where: { id: current.id } });
    const round = await tx.secretFriendRound.create({ data: { status: "GENERATED", assignments: { createMany: { data: pairs } } } });
    await audit(tx, adminId, "friend_generate", { roundId: round.id, count: pairs.length });
    return { ok: true, count: pairs.length } as const;
  });
}

export async function publishRound(adminId: number): Promise<{ ok: true } | Fail<"nothing_to_publish" | "published" | "stale">> {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    const round = await activeRound(tx);
    if (!round) return { ok: false, error: "nothing_to_publish" } as const;
    if (round.status === "PUBLISHED") return { ok: false, error: "published" } as const;
    // Состав или запреты изменились после жеребьёвки — нужно провести её заново
    if (!isValidDraw(await playerIds(tx), round.assignments, await tx.secretFriendExclusion.findMany())) return { ok: false, error: "stale" } as const;
    await tx.secretFriendRound.update({ where: { id: round.id }, data: { status: "PUBLISHED", publishedAt: new Date() } });
    await audit(tx, adminId, "friend_publish", { roundId: round.id });
    return { ok: true } as const;
  });
}

/** Закрыть игру: результат уходит в архив, новую жеребьёвку можно провести с нуля. */
export async function archiveRound(adminId: number): Promise<{ ok: true } | Fail<"no_round">> {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    const round = await activeRound(tx);
    if (!round) return { ok: false, error: "no_round" } as const;
    await tx.secretFriendRound.update({ where: { id: round.id }, data: { status: "ARCHIVED" } });
    await audit(tx, adminId, "friend_archive", { roundId: round.id, was: round.status });
    return { ok: true } as const;
  });
}

/**
 * Человек выбыл после публикации: тот, кто дарил ему, теперь дарит тому, кому дарил он.
 * Меняется ровно одно назначение, остальные пары остаются прежними.
 */
export async function withdrawPlayer(adminId: number, participantId: number): Promise<{ ok: true } | Fail<"no_round" | "not_playing" | "impossible">> {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    const round = await activeRound(tx);
    if (round?.status !== "PUBLISHED") return { ok: false, error: "no_round" } as const;
    const out = round.assignments.find((a) => a.giverId === participantId);
    const incoming = round.assignments.find((a) => a.receiverId === participantId);
    if (!out || !incoming) return { ok: false, error: "not_playing" } as const;
    const banned = await tx.secretFriendExclusion.count({ where: { giverId: incoming.giverId, receiverId: out.receiverId } });
    if (incoming.giverId === out.receiverId || banned) return { ok: false, error: "impossible" } as const;
    await tx.secretFriendAssignment.delete({ where: { id: out.id } });
    await tx.secretFriendAssignment.update({ where: { id: incoming.id }, data: { receiverId: out.receiverId, viewedAt: null } });
    await tx.participant.update({ where: { id: participantId }, data: { game: "DECLINED" } });
    await audit(tx, adminId, "friend_withdraw", { roundId: round.id, participantId });
    return { ok: true } as const;
  });
}

/**
 * Человек подтвердился после публикации: встраиваем его в случайную пару A → B, получается A → он → B.
 * Берём пару, где A ещё не открывал результат. Если открыли все — нужен явный force.
 */
export async function addLatePlayer(
  adminId: number,
  participantId: number,
  force = false,
): Promise<{ ok: true } | Fail<"no_round" | "not_found" | "already_playing" | "all_viewed" | "impossible">> {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    const round = await activeRound(tx);
    if (round?.status !== "PUBLISHED") return { ok: false, error: "no_round" } as const;
    if (round.assignments.some((a) => a.giverId === participantId)) return { ok: false, error: "already_playing" } as const;
    if (!(await tx.participant.findUnique({ where: { id: participantId } }))) return { ok: false, error: "not_found" } as const;
    const banned = new Set((await tx.secretFriendExclusion.findMany()).map((e) => `${e.giverId}>${e.receiverId}`));
    const fits = shuffle(round.assignments).filter((a) => !banned.has(`${a.giverId}>${participantId}`) && !banned.has(`${participantId}>${a.receiverId}`));
    if (!fits.length) return { ok: false, error: "impossible" } as const;
    const target = fits.find((a) => !a.viewedAt) ?? (force ? fits[0] : null);
    if (!target) return { ok: false, error: "all_viewed" } as const;
    await tx.secretFriendAssignment.update({ where: { id: target.id }, data: { receiverId: participantId, viewedAt: null } });
    await tx.secretFriendAssignment.create({ data: { roundId: round.id, giverId: participantId, receiverId: target.receiverId } });
    await tx.participant.update({ where: { id: participantId }, data: PLAYING });
    await audit(tx, adminId, "friend_add_late", { roundId: round.id, participantId, forced: !!target.viewedAt });
    return { ok: true } as const;
  });
}

export async function setExclusion(adminId: number, a: number, b: number, mutual: boolean): Promise<{ ok: true } | Fail<"not_found" | "same">> {
  if (a === b) return { ok: false, error: "same" };
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    if ((await tx.participant.count({ where: { id: { in: [a, b] } } })) !== 2) return { ok: false, error: "not_found" } as const;
    const data = [{ giverId: a, receiverId: b }, ...(mutual ? [{ giverId: b, receiverId: a }] : [])];
    await tx.secretFriendExclusion.createMany({ data, skipDuplicates: true });
    await audit(tx, adminId, "friend_exclude", { a, b, mutual });
    return { ok: true } as const;
  });
}

export async function removeExclusion(adminId: number, id: number): Promise<{ ok: true }> {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    await tx.secretFriendExclusion.deleteMany({ where: { id } });
    await audit(tx, adminId, "friend_unexclude", { id });
    return { ok: true } as const;
  });
}

export type FriendAdminState = {
  status: "DRAFT" | "GENERATED" | "PUBLISHED";
  counts: { playing: number; pending: number; declined: number; unlinked: number; assigned: number; viewed: number };
  /** результат жеребьёвки соответствует текущему составу и запретам */
  valid: boolean;
  publishedAt: string | null;
  players: { id: number; fullName: string; playing: boolean; assigned: boolean }[];
  exclusions: { id: number; giver: string; receiver: string }[];
  history: { action: string; at: string; adminId: string }[];
};

/** Состояние игры для админки. Имён пар здесь нет намеренно. */
export async function getFriendAdminState(): Promise<FriendAdminState> {
  const [round, people, exclusions, log] = await Promise.all([
    prisma.secretFriendRound.findFirst({ where: ACTIVE, include: { assignments: true } }),
    prisma.participant.findMany({ orderBy: { fullName: "asc" } }),
    prisma.secretFriendExclusion.findMany({ include: { giver: true, receiver: true }, orderBy: { id: "asc" } }),
    prisma.auditLog.findMany({ where: { action: { startsWith: "friend_" } }, orderBy: { id: "desc" }, take: 20 }),
  ]);
  const playing = people.filter((p) => p.registration === "CONFIRMED" && p.game === "PARTICIPATING");
  const assigned = new Set(round?.assignments.map((a) => a.giverId));
  return {
    status: (round?.status as "GENERATED" | "PUBLISHED" | undefined) ?? "DRAFT",
    counts: {
      playing: playing.length,
      pending: people.filter((p) => p.game !== "DECLINED" && p.registration !== "CANCELLED" && !playing.includes(p)).length,
      declined: people.filter((p) => p.game === "DECLINED" || p.registration === "CANCELLED").length,
      unlinked: playing.filter((p) => p.link !== "LINKED").length,
      assigned: assigned.size,
      viewed: round?.assignments.filter((a) => a.viewedAt).length ?? 0,
    },
    valid: !!round && isValidDraw(playing.map((p) => p.id), round.assignments, exclusions),
    publishedAt: round?.publishedAt?.toISOString() ?? null,
    players: people.map((p) => ({ id: p.id, fullName: p.fullName, playing: playing.includes(p), assigned: assigned.has(p.id) })),
    exclusions: exclusions.map((e) => ({ id: e.id, giver: e.giver.fullName, receiver: e.receiver.fullName })),
    history: log.map((l) => ({ action: l.action, at: l.createdAt.toISOString(), adminId: l.adminTelegramId.toString() })),
  };
}

/** Раскрытие пар — только SUPERADMIN, каждый просмотр пишется в журнал. */
export async function revealPairs(adminId: number): Promise<{ giver: string; receiver: string }[]> {
  return prisma.$transaction(async (tx) => {
    const round = await tx.secretFriendRound.findFirst({ where: ACTIVE, include: { assignments: { include: { giver: true, receiver: true } } } });
    await audit(tx, adminId, "friend_reveal", { roundId: round?.id ?? null });
    return (round?.assignments ?? []).map((a) => ({ giver: a.giver.fullName, receiver: a.receiver.fullName })).sort((x, y) => x.giver.localeCompare(y.giver, "ru"));
  });
}

// ---------- для участника ----------

export type MyFriend =
  | { status: "unknown" } // аккаунта нет в списке организатора
  | { status: "verification" | "registration_pending" | "not_playing" | "waiting" | "ready" }
  | { status: "opened"; recipient: string };

/** Только собственный результат. Имя отдаётся лишь после открытия подарка. */
export async function getMyFriend(user: TelegramUser): Promise<MyFriend> {
  const me = await findOrClaim(user);
  if (!me) return { status: "unknown" };
  if (me.link !== "LINKED") return { status: "verification" };
  const mine = await prisma.secretFriendAssignment.findFirst({
    where: { giverId: me.id, round: { status: "PUBLISHED" } },
    include: { receiver: { select: { fullName: true } } },
  });
  if (mine) return mine.viewedAt ? { status: "opened", recipient: mine.receiver.fullName } : { status: "ready" };
  if (me.game === "DECLINED" || me.registration === "CANCELLED") return { status: "not_playing" };
  if (me.registration === "PENDING" || me.game === "PENDING") return { status: "registration_pending" };
  return { status: "waiting" };
}

export async function openMyFriend(user: TelegramUser): Promise<MyFriend> {
  const me = await prisma.participant.findUnique({ where: { telegramId: BigInt(user.id) } });
  if (me?.link === "LINKED") {
    await prisma.secretFriendAssignment.updateMany({
      where: { giverId: me.id, viewedAt: null, round: { status: "PUBLISHED" } },
      data: { viewedAt: new Date() },
    });
  }
  return getMyFriend(user);
}
