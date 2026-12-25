import { prisma } from "@/lib/db";
import { audit } from "@/lib/booking/common";
import { env } from "@/lib/env";
import { botApi } from "@/lib/telegram/bot-api";

/** Пост в группу от имени бота. Группу подключает администратор: добавляет туда бота или назначает его админом. */
export const GROUP_LINK_ARG = "post";
/** Второй пост раньше этого срока — почти наверняка случайное двойное нажатие */
const PAUSE_MS = 30_000;

export type GroupPostState = { group: string | null; postedAt: string | null };

export async function getGroupPost(): Promise<GroupPostState> {
  const s = await prisma.eventSettings.findUnique({ where: { id: 1 } });
  return { group: s?.groupChatId ? s.groupTitle || "Группа" : env.channelId ? "Закрытый канал или группа участников" : null, postedAt: s?.groupPostedAt?.toISOString() ?? null };
}

/** false — эта группа уже подключена: Telegram о добавлении бота сообщает несколькими событиями подряд */
export async function connectGroup(adminId: number, chatId: number, title: string): Promise<boolean> {
  const data = { groupChatId: BigInt(chatId), groupTitle: title.slice(0, 200) };
  if ((await prisma.eventSettings.findUnique({ where: { id: 1 } }))?.groupChatId === data.groupChatId) return false;
  await prisma.$transaction(async (tx) => {
    await tx.eventSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
    await audit(tx, adminId, "group_connected", { title: data.groupTitle });
  });
  return true;
}

const message = (chat_id: number | string, text: string) => ({
  chat_id,
  text,
  link_preview_options: { is_disabled: true },
  reply_markup: { inline_keyboard: [[{ text: "🎁 Открыть Тайного друга", url: `https://t.me/${process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? ""}/seats?startapp=friend` }]] },
});

type Sent = { ok: true } | { ok: false; error: "bot_blocked" | "no_group" | "just_posted" | "group_denied" | "group_unknown" };

/** Показать пост самому себе, до отправки в группу */
export async function previewPost(adminId: number, text: string): Promise<Sent> {
  return (await botApi("sendMessage", message(adminId, text))).ok ? { ok: true } : { ok: false, error: "bot_blocked" };
}

export async function sendGroupPost(adminId: number, text: string, deliver = (chat: number) => botApi("sendMessage", message(chat, text))): Promise<Sent> {
  const s = await prisma.eventSettings.findUnique({ where: { id: 1 } });
  const chat = s?.groupChatId ? Number(s.groupChatId) : env.channelId;
  if (!chat) return { ok: false, error: "no_group" };
  // отметку ставим до отправки: параллельное второе нажатие не пройдёт
  const now = new Date();
  const { count } = await prisma.eventSettings.updateMany({
    where: { id: 1, OR: [{ groupPostedAt: null }, { groupPostedAt: { lt: new Date(now.getTime() - PAUSE_MS) } }] },
    data: { groupPostedAt: now },
  });
  if (!count) return { ok: false, error: "just_posted" };
  let sent = await deliver(Number(chat));
  // обычная группа стала супергруппой: Telegram сообщает новый номер
  const moved = sent.parameters?.migrate_to_chat_id;
  if (!sent.ok && moved) {
    await prisma.eventSettings.update({ where: { id: 1 }, data: { groupChatId: BigInt(moved) } });
    sent = await deliver(moved);
  }
  if (sent.ok) {
    await prisma.$transaction((tx) => audit(tx, adminId, "group_post", { text }));
    return { ok: true };
  }
  // Telegram ответил отказом — поста точно нет, можно сразу повторить. Не ответил — неизвестно, отметка остаётся
  if (!sent.error_code) return { ok: false, error: "group_unknown" };
  await prisma.eventSettings.update({ where: { id: 1 }, data: { groupPostedAt: s?.groupPostedAt ?? null } });
  return { ok: false, error: "group_denied" };
}
