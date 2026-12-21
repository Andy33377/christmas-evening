import { botApi } from "@/lib/telegram/bot-api";
import type { Sender } from "./service";

/** Отправка через основного бота (Bot API). Пишет только тем, кто уже привязан. */
export const botSender: Sender = async (to, text) => {
  if (!to.telegramId) return { ok: false, kind: "failed", error: "Нет Telegram ID" };
  const r = await botApi("sendMessage", { chat_id: Number(to.telegramId), text, link_preview_options: { is_disabled: true } });
  if (r.ok) return { ok: true };
  if (r.error_code === 429) return { ok: false, kind: "wait", seconds: r.parameters?.retry_after ?? 30, error: "Telegram просит подождать" };
  if (r.error_code === 403) return { ok: false, kind: "failed", error: "Человек не запускал бота или заблокировал его" };
  return { ok: false, kind: "failed", error: r.error_code ? `Ошибка Telegram ${r.error_code}` : "Нет ответа от Telegram. Проверьте чат перед повтором" };
};
