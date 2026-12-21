import { Api, type TelegramClient } from "telegram";
import type { Sender, SendResult } from "../../src/lib/comms/service";

/** Перевод ошибок MTProto в действия очереди. */
export function classifyError(e: unknown): SendResult {
  const err = e as { errorMessage?: string; seconds?: number; message?: string };
  const code = err.errorMessage ?? err.message ?? "";
  if (/^(FLOOD_WAIT|SLOWMODE_WAIT|FLOOD)/.test(code) || typeof err.seconds === "number") {
    const seconds = Math.max(err.seconds ?? 60, 1);
    return { ok: false, kind: "wait", seconds, error: `Telegram просит подождать ${seconds} с` };
  }
  if (/PEER_FLOOD|USER_RESTRICTED|FROZEN|AUTH_KEY|SESSION_REVOKED|USER_DEACTIVATED_BAN/.test(code)) {
    return { ok: false, kind: "restricted", error: "Telegram ограничил аккаунт UserBot. Очередь остановлена" };
  }
  if (/USERNAME_(INVALID|NOT_OCCUPIED)|PEER_ID_INVALID|No user has|Cannot find any entity|Could not find the input entity/i.test(code)) {
    return { ok: false, kind: "contact", error: "Контакт в Telegram не найден" };
  }
  if (/USER_IS_BLOCKED|YOU_BLOCKED_USER|USER_PRIVACY_RESTRICTED|PRIVACY_PREMIUM_REQUIRED|INPUT_USER_DEACTIVATED|CHAT_WRITE_FORBIDDEN/.test(code)) {
    return { ok: false, kind: "opted_out", error: "Человек ограничил сообщения или аккаунт недоступен" };
  }
  return { ok: false, kind: "failed", error: `Ошибка отправки ${/^[A-Z0-9_]+$/.test(code) ? code : ""}`.trim() };
}

export const mockSender: Sender = async () => ({ ok: true, mock: true });

export function liveSender(client: TelegramClient): Sender {
  return async (to, text) => {
    try {
      let peer: Api.TypeEntityLike;
      if (to.username) {
        const entity = await client.getEntity(to.username);
        // username мог достаться каналу или боту
        if (!(entity instanceof Api.User) || entity.bot) return { ok: false, kind: "contact", error: "Username принадлежит не человеку" };
        peer = entity;
      } else if (to.link === "LINKED" && to.telegramId) {
        peer = await client.getInputEntity(to.telegramId.toString());
      } else if (to.phone) {
        // Только уже существующие контакты организатора: новые номера не импортируем и не проверяем
        const contacts = await client.invoke(new Api.contacts.GetContacts({}));
        const found = contacts instanceof Api.contacts.Contacts ? contacts.users.find((u) => u instanceof Api.User && samePhone(u.phone, to.phone!)) : undefined;
        if (!found) return { ok: false, kind: "contact", error: "Номера нет в контактах организатора" };
        peer = found;
      } else return { ok: false, kind: "contact", error: "Нет контакта" };
      await client.sendMessage(peer, { message: text, linkPreview: false });
      return { ok: true };
    } catch (e) {
      return classifyError(e);
    }
  };
}

/** 0777 12345 и +373 777 12345 — один номер (Приднестровье/Молдова). */
export function samePhone(a: string | undefined, b: string): boolean {
  const norm = (p: string) => p.replace(/\D/g, "").replace(/^00/, "").replace(/^0(?=\d{8}$)/, "373");
  return !!a && norm(a) === norm(b);
}
