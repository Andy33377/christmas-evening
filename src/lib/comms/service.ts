import { createHash } from "node:crypto";
import type { MessageChannel, MessageStatus, Participant } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/booking/common";
import { createInvitation, inviteUrl } from "@/lib/guests/link";
import { renderTemplate, TEMPLATE_KEYS, TEMPLATES, unknownVars, type TemplateKey } from "./templates";

/**
 * Очередь сообщений: DRAFT → (организатор подтвердил) QUEUED → SENDING → SENT | FAILED; CANCELLED — отменено.
 * Каждое сообщение отправляется не более одного раза: если процесс упал посреди отправки, оно не повторяется само.
 */
export type SendResult =
  | { ok: true; mock?: boolean }
  | { ok: false; kind: "wait"; seconds: number; error: string } // временное ограничение Telegram
  | { ok: false; kind: "restricted"; error: string } // Telegram ограничил аккаунт — останавливаем очередь
  | { ok: false; kind: "contact"; error: string } // контакт не найден — ручная проверка
  | { ok: false; kind: "failed"; error: string }
  | { ok: false; kind: "opted_out"; error: string };

export type Sender = (to: Pick<Participant, "username" | "phone" | "telegramId" | "link">, text: string) => Promise<SendResult>;

const MOCK_NOTE = "Тестовый режим: сообщение не отправлялось";
const appLink = () => `https://t.me/${process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? ""}/seats`;

export async function getTemplates(): Promise<Record<TemplateKey, string>> {
  const saved = new Map((await prisma.messageTemplate.findMany()).map((t) => [t.key, t.body]));
  return Object.fromEntries(TEMPLATE_KEYS.map((k) => [k, saved.get(k) ?? TEMPLATES[k].body])) as Record<TemplateKey, string>;
}

export async function saveTemplate(adminId: number, key: TemplateKey, body: string) {
  if (unknownVars(body).length) return { ok: false, error: "unknown_variable" } as const;
  await prisma.$transaction(async (tx) => {
    await tx.messageTemplate.upsert({ where: { key }, create: { key, body }, update: { body } });
    await audit(tx, adminId, "template_save", { key });
  });
  return { ok: true } as const;
}

/** Почему человеку нельзя отправить; null — можно. */
export function skipReason(p: Participant, channel: MessageChannel, template: TemplateKey): string | null {
  if (p.optedOut) return "отказались от сообщений";
  if (p.registration === "CANCELLED") return "регистрация отменена";
  if (channel === "BOT") {
    if (p.link !== "LINKED" || !p.telegramId) return "не привязаны к приложению";
  } else {
    if (p.reviewReason) return "нужна ручная проверка контакта";
    if (!p.username && !p.phone && p.link !== "LINKED") return "нет контакта";
  }
  if (template === "invite" && p.link === "LINKED") return "уже в приложении";
  if (template === "friend_published" && p.game !== "PARTICIPATING") return "не участвуют в Тайном друге";
  return null;
}

/** Подготовить сообщения. Ничего не отправляет: нужен отдельный шаг confirmDrafts. */
export async function createDrafts(adminId: number, input: { channel: MessageChannel; template: TemplateKey; body: string; participantIds: number[] }) {
  const { channel, template, body } = input;
  if (!body.trim() || unknownVars(body).length) return { ok: false, error: body.trim() ? "unknown_variable" : "empty_body" } as const;
  return prisma.$transaction(async (tx) => {
    const people = await tx.participant.findMany({ where: { id: { in: input.participantIds } } });
    const skipped: Record<string, number> = {};
    const skip = (r: string) => void (skipped[r] = (skipped[r] ?? 0) + 1);
    // Своё сообщение и напоминание можно слать повторно с другим текстом; остальные шаблоны — один раз на человека
    const variant = template === "custom" || template === "reminder" ? `:${createHash("sha256").update(body).digest("hex").slice(0, 12)}` : "";
    let created = 0;
    for (const p of people) {
      const reason = skipReason(p, channel, template);
      if (reason) {
        skip(reason);
        continue;
      }
      const dedupeKey = `${channel}:${template}${variant}:${p.id}`;
      const { count } = await tx.outboxMessage.createMany({ data: { participantId: p.id, channel, template, body, dedupeKey }, skipDuplicates: true });
      if (count) {
        created++;
        continue;
      }
      // Неудачное, отменённое и «отправленное» в тестовом режиме можно подготовить снова, настоящее — нет
      const again = await tx.outboxMessage.updateMany({
        where: { dedupeKey, OR: [{ status: { in: ["FAILED", "CANCELLED", "DRAFT"] } }, { status: "SENT", lastError: MOCK_NOTE }] },
        data: { body, status: "DRAFT", attempts: 0, lastError: null, sentAt: null, notBefore: new Date() },
      });
      if (again.count) created++;
      else skip("уже отправлено или в очереди");
    }
    await audit(tx, adminId, "comms_draft", { channel, template, created });
    return { ok: true, created, skipped } as const;
  });
}

/** Организатор подтвердил список получателей. */
export async function confirmDrafts(adminId: number, channel: MessageChannel) {
  return prisma.$transaction(async (tx) => {
    const drafts = await tx.outboxMessage.findMany({ where: { channel, status: "DRAFT" }, select: { id: true, participantId: true, template: true } });
    const { count } = await tx.outboxMessage.updateMany({ where: { id: { in: drafts.map((d) => d.id) }, status: "DRAFT" }, data: { status: "QUEUED", notBefore: new Date() } });
    await tx.participant.updateMany({
      where: { id: { in: drafts.filter((d) => d.template === "invite").map((d) => d.participantId) }, invite: { not: "ACCEPTED" } },
      data: { invite: "QUEUED" },
    });
    await audit(tx, adminId, "comms_confirm", { channel, count });
    return { ok: true, count } as const;
  });
}

/** Отменить всё, что ещё не отправлено. */
export async function cancelPending(adminId: number, channel: MessageChannel) {
  return prisma.$transaction(async (tx) => {
    const where = { channel, status: { in: ["DRAFT", "QUEUED"] as MessageStatus[] } };
    const invites = await tx.outboxMessage.findMany({ where: { ...where, template: "invite" }, select: { participantId: true } });
    const { count } = await tx.outboxMessage.updateMany({ where, data: { status: "CANCELLED" } });
    await tx.participant.updateMany({ where: { id: { in: invites.map((i) => i.participantId) }, invite: "QUEUED" }, data: { invite: "NOT_SENT" } });
    await audit(tx, adminId, "comms_cancel", { channel, count });
    return { ok: true, count } as const;
  });
}

export async function setQueuePaused(adminId: number, paused: boolean) {
  await prisma.$transaction(async (tx) => {
    const data = { queuePaused: paused, ...(paused ? {} : { userbotError: null }) };
    await tx.eventSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
    await audit(tx, adminId, paused ? "comms_pause" : "comms_resume");
  });
  return { ok: true } as const;
}

const STALE_MS = 10 * 60 * 1000;

/** Отправить следующее сообщение очереди. "idle" — нечего отправлять или очередь остановлена. */
export async function processNext(channel: MessageChannel, send: Sender): Promise<"idle" | "sent" | "failed" | "waiting"> {
  // Процесс упал во время отправки: доставлено или нет — неизвестно, поэтому не повторяем
  await prisma.outboxMessage.updateMany({
    where: { channel, status: "SENDING", updatedAt: { lt: new Date(Date.now() - STALE_MS) } },
    data: { status: "FAILED", lastError: "Отправка прервана. Проверьте чат перед повтором" },
  });

  const msg = await prisma.$transaction(async (tx) => {
    if (channel === "USERBOT") {
      const s = await tx.eventSettings.findUnique({ where: { id: 1 } });
      if (!s || s.queuePaused) return null;
    }
    const [row] = await tx.$queryRaw<{ id: number }[]>`
      SELECT "id" FROM "OutboxMessage"
      WHERE "channel" = ${channel}::"MessageChannel" AND "status" = 'QUEUED' AND "notBefore" <= now()
      ORDER BY "id" LIMIT 1 FOR UPDATE SKIP LOCKED`;
    if (!row) return null;
    return tx.outboxMessage.update({ where: { id: row.id }, data: { status: "SENDING", attempts: { increment: 1 } }, include: { participant: true } });
  });
  if (!msg) return "idle";

  const p = msg.participant;
  const finish = async (data: { status: MessageStatus; lastError?: string | null; notBefore?: Date; sentAt?: Date }) => void (await prisma.outboxMessage.update({ where: { id: msg.id }, data }));
  // За время ожидания человек мог отказаться или уже войти в приложение
  const reason = skipReason(p, channel, msg.template as TemplateKey);
  if (reason) {
    await finish({ status: "CANCELLED", lastError: reason });
    return "failed";
  }

  let result: SendResult;
  try {
    const link = p.link === "LINKED" || !msg.body.includes("{ссылка}") ? appLink() : inviteUrl(await createInvitation(p.id));
    result = await send(p, renderTemplate(msg.body, { name: p.fullName, link }));
  } catch (e) {
    // Текст ошибки может содержать личные данные — в журнал только её тип
    result = { ok: false, kind: "failed", error: e instanceof Error ? e.name : "Неизвестная ошибка" };
  }
  await prisma.deliveryAttempt.create({ data: { messageId: msg.id, ok: result.ok, mock: result.ok && !!result.mock, error: result.ok ? null : result.error } });

  if (result.ok) {
    await finish({ status: "SENT", sentAt: new Date(), lastError: result.mock ? MOCK_NOTE : null });
    if (msg.template === "invite" && !result.mock) await prisma.participant.updateMany({ where: { id: p.id, invite: { not: "ACCEPTED" } }, data: { invite: "SENT" } });
    return "sent";
  }
  if (result.kind === "wait" || result.kind === "restricted") {
    const seconds = result.kind === "wait" ? result.seconds : 0;
    const notBefore = new Date(Date.now() + seconds * 1000);
    await finish({ status: "QUEUED", lastError: result.error, notBefore });
    // Весь канал ждёт столько, сколько попросил Telegram
    await prisma.outboxMessage.updateMany({ where: { channel, status: "QUEUED", notBefore: { lt: notBefore } }, data: { notBefore } });
    if (channel === "USERBOT" && (result.kind === "restricted" || seconds > 120)) {
      await prisma.eventSettings.update({ where: { id: 1 }, data: { queuePaused: true, userbotError: result.error } });
    }
    return "waiting";
  }
  await finish({ status: "FAILED", lastError: result.error });
  await prisma.participant.update({
    where: { id: p.id },
    data: {
      ...(msg.template === "invite" ? { invite: "FAILED" as const } : {}),
      ...(result.kind === "contact" ? { reviewReason: result.error } : {}),
      ...(result.kind === "opted_out" && channel === "USERBOT" ? { optedOut: true } : {}),
    },
  });
  return "failed";
}

/** «стоп» от участника: больше не пишем, неотправленное отменяем. */
export async function optOut(where: { telegramId: bigint } | { username: string } | { phone: string }): Promise<boolean> {
  if ("telegramId" in where) {
    await prisma.botUser.updateMany({ where, data: { optedOut: true } });
    await prisma.broadcastMessage.updateMany({ where: { ...where, status: "QUEUED" }, data: { status: "CANCELLED", error: "отказались от сообщений" } });
  }
  // старые записи могли сохраниться без кода страны: 77712345 или 077712345
  const local = "phone" in where ? /^373(\d{8})$/.exec(where.phone)?.[1] : undefined;
  const people = await prisma.participant.findMany({ where: "phone" in where && local ? { phone: { in: [where.phone, local, `0${local}`] } } : where, select: { id: true } });
  if (!people.length) return false;
  const ids = people.map((p) => p.id);
  await prisma.$transaction([
    prisma.participant.updateMany({ where: { id: { in: ids } }, data: { optedOut: true } }),
    prisma.outboxMessage.updateMany({ where: { participantId: { in: ids }, status: { in: ["DRAFT", "QUEUED"] } }, data: { status: "CANCELLED", lastError: "отказались от сообщений" } }),
  ]);
  return true;
}

export async function heartbeat(mode: "mock" | "live") {
  const before = await prisma.eventSettings.findUnique({ where: { id: 1 }, select: { userbotMode: true } });
  // Переход с тестового режима на настоящий: очередь, запущенная для проверки, не должна уйти людям сама
  const data = { userbotSeenAt: new Date(), userbotMode: mode, ...(mode === "live" && before?.userbotMode !== "live" ? { queuePaused: true } : {}) };
  await prisma.eventSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
}

export async function getCommsState() {
  const [settings, templates, groups, messages, review] = await Promise.all([
    prisma.eventSettings.findUnique({ where: { id: 1 } }),
    getTemplates(),
    prisma.outboxMessage.groupBy({ by: ["channel", "status"], _count: true }),
    prisma.outboxMessage.findMany({ orderBy: { updatedAt: "desc" }, take: 100, include: { participant: { select: { fullName: true } } } }),
    prisma.participant.count({ where: { reviewReason: { not: null } } }),
  ]);
  const seen = settings?.userbotSeenAt;
  return {
    templates,
    paused: settings?.queuePaused ?? true,
    userbot: { online: !!seen && Date.now() - seen.getTime() < 60_000, mode: settings?.userbotMode ?? null, error: settings?.userbotError ?? null, seenAt: seen?.toISOString() ?? null },
    counts: groups.map((g) => ({ channel: g.channel, status: g.status, count: g._count })),
    needsReview: review,
    messages: messages.map((m) => ({
      id: m.id,
      name: m.participant.fullName,
      channel: m.channel,
      template: m.template,
      status: m.status,
      error: m.lastError,
      at: (m.sentAt ?? m.updatedAt).toISOString(),
    })),
  };
}
export type CommsState = Awaited<ReturnType<typeof getCommsState>>;
