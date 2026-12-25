import { prisma } from "@/lib/db";
import { audit, readState } from "@/lib/booking/common";
import { getGroupPost, sendGroupPost } from "@/lib/group-post";
import { botApi } from "@/lib/telegram/bot-api";
import { BROADCAST_BUTTON, BROADCASTS, toHtml, type BroadcastKind } from "./text";

/**
 * Общая рассылка от бота всем, кто его открывал. Начинается только по нажатию администратора.
 * Каждому сообщение уходит не более одного раза: прерванная отправка сама не повторяется.
 */

/** Запомнить человека, открывшего бота или приложение. Ошибка не должна мешать войти. */
export async function rememberBotUser(telegramId: number) {
  await prisma.botUser.createMany({ data: { telegramId: BigInt(telegramId) }, skipDuplicates: true }).catch((e) => console.error("[bot-user]", e instanceof Error ? e.name : e));
}

/** Все, кто открывал бота, кроме написавших «стоп» и тех, чью регистрацию организатор отменил. */
async function audience() {
  const [users, out] = await Promise.all([
    prisma.botUser.findMany({ where: { optedOut: false }, select: { telegramId: true } }),
    prisma.participant.findMany({ where: { telegramId: { not: null }, OR: [{ optedOut: true }, { registration: "CANCELLED" }] }, select: { telegramId: true } }),
  ]);
  const skip = new Set(out.map((p) => p.telegramId));
  return users.map((u) => u.telegramId).filter((id) => !skip.has(id));
}

const post = (chatId: number, kind: BroadcastKind, body: string, origin: string) =>
  botApi("sendPhoto", {
    chat_id: chatId,
    photo: `${origin}${BROADCASTS[kind].image}`,
    caption: toHtml(body),
    parse_mode: "HTML",
    reply_markup: { inline_keyboard: [[{ text: BROADCAST_BUTTON, url: `https://t.me/${process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? ""}/seats?startapp=seats` }]] },
  });

export async function testBroadcast(adminId: number, kind: BroadcastKind, body: string, origin: string) {
  const r = await post(adminId, kind, body, origin);
  return r.ok ? ({ ok: true } as const) : ({ ok: false, error: r.error_code === 403 ? "bot_blocked" : "send_failed" } as const);
}

/** То же сообщение постом в подключённую группу. Защита от двойного нажатия общая с обычным постом. */
export const postToGroup = (adminId: number, kind: BroadcastKind, body: string, origin: string) => sendGroupPost(adminId, body, (chat) => post(chat, kind, body, origin));

/** Создать очередь. Тем, кто уже получил этот же текст, второй раз не отправляем. */
export async function startBroadcast(adminId: number, kind: BroadcastKind, body: string) {
  const ids = await audience();
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('broadcast'))`;
    if (await tx.broadcastMessage.count({ where: { status: { in: ["QUEUED", "SENDING"] } } })) return { ok: false, error: "broadcast_running" } as const;
    const got = new Set((await tx.broadcastMessage.findMany({ where: { status: "SENT", broadcast: { body } }, select: { telegramId: true } })).map((m) => m.telegramId));
    const to = ids.filter((id) => !got.has(id));
    if (!to.length) return { ok: false, error: "nobody_left" } as const;
    const { id } = await tx.broadcast.create({ data: { kind, body } });
    await tx.broadcastMessage.createMany({ data: to.map((telegramId) => ({ broadcastId: id, telegramId })) });
    await audit(tx, adminId, "broadcast_start", { id, kind, count: to.length });
    return { ok: true, count: to.length } as const;
  });
}

const STALE_MS = 10 * 60 * 1000;
async function expireStale() {
  await prisma.broadcastMessage.updateMany({ where: { status: "SENDING", updatedAt: { lt: new Date(Date.now() - STALE_MS) } }, data: { status: "FAILED", error: "Отправка прервана" } });
}

/** Порция за вызов: функция на Vercel ограничена по времени, админка повторяет запрос до конца очереди. */
export async function sendBroadcast(origin: string, budgetMs = 6000) {
  const started = Date.now();
  let sent = 0;
  let failed = 0;
  await expireStale();
  while (Date.now() - started < budgetMs) {
    const [msg] = await prisma.$queryRaw<{ id: number; telegramId: bigint; kind: BroadcastKind; body: string }[]>`
      UPDATE "BroadcastMessage" m SET "status" = 'SENDING', "updatedAt" = now()
      FROM "Broadcast" b
      WHERE b."id" = m."broadcastId" AND m."id" = (
        SELECT "id" FROM "BroadcastMessage" WHERE "status" = 'QUEUED' ORDER BY "id" LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      RETURNING m."id", m."telegramId", b."kind", b."body"`;
    if (!msg) return { ok: true, sent, failed, more: false, wait: 0 } as const;
    const r = await post(Number(msg.telegramId), msg.kind, msg.body, origin);
    if (r.error_code === 429) {
      await prisma.broadcastMessage.update({ where: { id: msg.id }, data: { status: "QUEUED" } });
      return { ok: true, sent, failed, more: true, wait: r.parameters?.retry_after ?? 30 } as const;
    }
    if (r.ok) sent++;
    else failed++;
    const error = r.ok ? null : r.error_code === 403 ? "Не запускал бота или заблокировал его" : r.error_code ? `Ошибка Telegram ${r.error_code}` : "Нет ответа от Telegram";
    await prisma.broadcastMessage.update({ where: { id: msg.id }, data: { status: r.ok ? "SENT" : "FAILED", error } });
  }
  return { ok: true, sent, failed, more: true, wait: 0 } as const;
}

export async function cancelBroadcast(adminId: number) {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.broadcastMessage.updateMany({ where: { status: "QUEUED" }, data: { status: "CANCELLED" } });
    await audit(tx, adminId, "broadcast_cancel", { count });
    return { ok: true, count } as const;
  });
}

export async function getBroadcastState() {
  await expireStale();
  const [people, last, seating, group] = await Promise.all([audience(), prisma.broadcast.findFirst({ orderBy: { id: "desc" } }), readState(), getGroupPost()]);
  const groups = last ? await prisma.broadcastMessage.groupBy({ by: ["status"], where: { broadcastId: last.id }, _count: true }) : [];
  const n = (...s: string[]) => groups.filter((g) => s.includes(g.status)).reduce((a, g) => a + g._count, 0);
  return {
    audience: people.length,
    seatingOpen: seating === "OPEN",
    ...group,
    last: last && { at: last.createdAt.toISOString(), sent: n("SENT"), failed: n("FAILED"), queued: n("QUEUED", "SENDING"), cancelled: n("CANCELLED") },
  };
}
export type BroadcastState = Awaited<ReturnType<typeof getBroadcastState>>;
