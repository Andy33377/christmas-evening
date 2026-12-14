import { prisma } from "@/lib/db";
import { setBookingState } from "@/lib/booking/admin";
import { POST_BUTTON_TEXT } from "@/lib/channel-post-text";

export { DEFAULT_POST_TEXT, POST_BUTTON_TEXT } from "@/lib/channel-post-text";

type BotCall = (method: string, payload: Record<string, unknown>) => Promise<{ ok: boolean; error_code?: number; description?: string }>;

export type ChannelPostResult = { ok: true } | { ok: false; error: "channel_not_set" | "bot_no_rights" | "send_failed" };

/**
 * Публикует пост в закрытый канал от имени бота с кнопкой, открывающей Mini App.
 * В каналах Telegram разрешает только URL-кнопки, поэтому ссылка — t.me/<бот>/seats.
 */
export async function publishChannelPost(
  adminId: number,
  { text, openBooking }: { text: string; openBooking: boolean },
  { call, channelId, botUsername }: { call: BotCall; channelId: string; botUsername: string },
): Promise<ChannelPostResult> {
  if (!/^-100\d+$/.test(channelId) && !/^@\w+$/.test(channelId)) return { ok: false, error: "channel_not_set" };

  const res = await call("sendMessage", {
    chat_id: channelId,
    text,
    link_preview_options: { is_disabled: true },
    reply_markup: { inline_keyboard: [[{ text: POST_BUTTON_TEXT, url: `https://t.me/${botUsername}/seats` }]] },
  });

  if (!res.ok) {
    return { ok: false, error: res.error_code === 400 || res.error_code === 403 ? "bot_no_rights" : "send_failed" };
  }
  // Открываем сразу после публикации (тот же запрос — доли секунды). Если пост не ушёл,
  // бронирование остаётся закрытым.
  if (openBooking) await setBookingState(adminId, "OPEN");
  await prisma.auditLog.create({
    data: { adminTelegramId: BigInt(adminId), action: "channel_post", details: { text, openBooking } },
  });
  return { ok: true };
}

export async function lastChannelPostAt(): Promise<string | null> {
  const last = await prisma.auditLog.findFirst({ where: { action: "channel_post" }, orderBy: { createdAt: "desc" } });
  return last?.createdAt.toISOString() ?? null;
}
