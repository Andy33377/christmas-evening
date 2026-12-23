import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { resolveRole } from "@/lib/access";
import { optOut } from "@/lib/comms/service";
import { connectGroup, GROUP_LINK_ARG } from "@/lib/group-post";
import { EVENT_CHECKIN_LABEL, EVENT_DATE_LABEL, EVENT_TIME_LABEL } from "@/lib/time";

/**
 * Вход на сайт через бота (QR-код):
 *  1. браузер создаёт запрос и получает случайный секрет (nonce);
 *  2. QR-код ведёт в бота: t.me/<бот>?start=login_<nonce>;
 *  3. бот проверяет, что это администратор, и просит нажать «Подтвердить вход»;
 *  4. браузер опрашивает статус и, когда вход подтверждён, получает cookie сессии.
 * Nonce знает только браузер, начавший вход, поэтому подтверждённую сессию забрать может только он.
 */

export const LOGIN_TTL_MS = 5 * 60 * 1000;
const NONCE_RE = /^[a-f0-9]{32}$/;

export async function createLoginRequest(): Promise<string> {
  const id = randomBytes(16).toString("hex");
  await prisma.loginRequest.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - LOGIN_TTL_MS) } } });
  await prisma.loginRequest.create({ data: { id } });
  return id;
}

async function findActive(nonce: string) {
  if (!NONCE_RE.test(nonce)) return null;
  const req = await prisma.loginRequest.findUnique({ where: { id: nonce } });
  if (!req || req.createdAt.getTime() < Date.now() - LOGIN_TTL_MS) return null;
  return req;
}

/** Админ нажал «Подтвердить вход» в боте. */
export async function approveLoginRequest(nonce: string, user: { id: number; username?: string }): Promise<"ok" | "expired" | "not_admin"> {
  if (!(await resolveRole(user))) return "not_admin";
  if (!(await findActive(nonce))) return "expired";
  await prisma.loginRequest.update({ where: { id: nonce }, data: { telegramId: BigInt(user.id) } });
  return "ok";
}

/** Опрос из браузера: вернёт Telegram ID один раз, после чего запрос удаляется. */
export async function pollLoginRequest(nonce: string): Promise<{ status: "pending" | "expired" } | { status: "approved"; telegramId: number }> {
  const req = await findActive(nonce);
  if (!req) return { status: "expired" };
  if (!req.telegramId) return { status: "pending" };
  const deleted = await prisma.loginRequest.deleteMany({ where: { id: nonce, telegramId: req.telegramId } });
  if (deleted.count !== 1) return { status: "expired" }; // уже забрали параллельным запросом
  return { status: "approved", telegramId: Number(req.telegramId) };
}

// ---------- обработка сообщений бота ----------

type Update = {
  message?: { chat: { id: number; type: string; title?: string }; from?: { id: number; username?: string }; text?: string };
  callback_query?: { id: string; from: { id: number; username?: string }; data?: string; message?: { chat: { id: number }; message_id: number } };
};

type BotCall = (method: string, payload: Record<string, unknown>) => Promise<unknown>;

export async function handleBotUpdate(update: Update, call: BotCall, botUsername: string) {
  const msg = update.message;
  // Бота добавили в группу по ссылке из админки: Telegram сам пишет там «/start@бот post» от имени того, кто добавил
  if (msg?.text && (msg.chat.type === "group" || msg.chat.type === "supergroup") && msg.from) {
    const [command, arg] = msg.text.trim().split(/\s+/, 2);
    if (command.toLowerCase() !== `/start@${botUsername.toLowerCase()}` || arg !== GROUP_LINK_ARG) return;
    const role = await resolveRole(msg.from);
    if (role !== "ADMIN" && role !== "SUPERADMIN") return; // в чужой группе молчим
    await connectGroup(msg.from.id, msg.chat.id, msg.chat.title ?? "");
    await call("sendMessage", { chat_id: msg.from.id, text: `Группа «${msg.chat.title ?? ""}» подключена. Вернитесь в админку, раздел «Объявления», чтобы отправить пост.` });
    return;
  }
  if (msg?.text && msg.chat.type === "private" && msg.from) {
    const [command, arg = ""] = msg.text.trim().split(/\s+/, 2);
    if (/^\/?(stop|стоп)$/i.test(command)) {
      await optOut({ telegramId: BigInt(msg.from.id) });
      await call("sendMessage", { chat_id: msg.chat.id, text: "Больше не будем присылать сообщения. Приложение по-прежнему доступно." });
      return;
    }
    if (command !== "/start") return;

    if (arg.startsWith("login_")) {
      const nonce = arg.slice(6);
      if (!(await resolveRole(msg.from))) {
        await call("sendMessage", { chat_id: msg.chat.id, text: "Этот аккаунт не входит в список администраторов." });
        return;
      }
      if (!(await findActive(nonce))) {
        await call("sendMessage", { chat_id: msg.chat.id, text: "Ссылка для входа устарела. Обновите страницу на сайте." });
        return;
      }
      await call("sendMessage", {
        chat_id: msg.chat.id,
        text: "Вход в панель управления рассадкой.\nПодтвердите, только если вы сами сейчас открыли сайт.",
        reply_markup: { inline_keyboard: [[{ text: "Подтвердить вход", callback_data: `login:${nonce}` }]] },
      });
      return;
    }

    // Личную ссылку могли открыть через бота — передаём её в приложение, там она и проверяется
    const invite = /^inv_[A-Za-z0-9_-]{22}$/.test(arg) ? `?startapp=${arg}` : "";
    await call("sendMessage", {
      chat_id: msg.chat.id,
      text: `Рождественский вечер в церкви «Спасение».\n${EVENT_DATE_LABEL}, начало в ${EVENT_TIME_LABEL}. Регистрация гостей с ${EVENT_CHECKIN_LABEL}.\n\nВ приложении можно выбрать место в зале и узнать своего Тайного друга.`,
      reply_markup: { inline_keyboard: [[{ text: "Открыть приложение", url: `https://t.me/${botUsername}/seats${invite}` }]] },
    });
    return;
  }

  const cb = update.callback_query;
  if (cb?.data?.startsWith("login:")) {
    const result = await approveLoginRequest(cb.data.slice(6), cb.from);
    const text = {
      ok: "Вход подтверждён. Вернитесь на сайт.",
      expired: "Ссылка для входа устарела. Обновите страницу на сайте.",
      not_admin: "Этот аккаунт не входит в список администраторов.",
    }[result];
    await call("answerCallbackQuery", { callback_query_id: cb.id, text });
    if (cb.message) await call("editMessageText", { chat_id: cb.message.chat.id, message_id: cb.message.message_id, text });
  }
}
