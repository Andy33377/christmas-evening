import "dotenv/config";
import { Api, TelegramClient } from "telegram";
import { NewMessage, type NewMessageEvent } from "telegram/events/index.js";
import { StringSession } from "telegram/sessions/index.js";
import { LogLevel } from "telegram/extensions/Logger.js";
import { heartbeat, optOut, processNext, type Sender } from "../../src/lib/comms/service";
import { liveSender, mockSender } from "./sender.mjs";
import { decryptSession, requireEnv } from "./session.mjs";

/**
 * Процесс UserBot: npm run userbot
 * По умолчанию — тестовый режим: очередь проходит полностью, но ничего не отправляется.
 * Настоящая отправка — только при USERBOT_LIVE=1 и после запуска очереди в админке.
 */
const live = process.env.USERBOT_LIVE === "1";
const PAUSE_MS = Number(process.env.USERBOT_PAUSE_MS) || (live ? 25_000 : 500);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let client: TelegramClient | null = null;
let send: Sender = mockSender;
if (live) {
  requireEnv("NEXT_PUBLIC_TELEGRAM_BOT_USERNAME"); // без имени бота личные ссылки ушли бы сломанными
  const session = new StringSession(decryptSession(requireEnv("USERBOT_SESSION"), requireEnv("USERBOT_SESSION_KEY", 16)));
  // floodSleepThreshold: 0 — ограничения не «пережидаем» молча, а показываем организатору
  client = new TelegramClient(session, Number(requireEnv("TELEGRAM_API_ID")), requireEnv("TELEGRAM_API_HASH"), { connectionRetries: 5, floodSleepThreshold: 0 });
  client.setLogLevel(LogLevel.NONE);
  await client.connect();
  if (!(await client.checkAuthorization())) throw new Error("Сессия UserBot недействительна, выполните npm run userbot:login");
  send = liveSender(client);

  // «стоп» в ответ — больше не пишем. Остальные входящие не читаем и не сохраняем
  client.addEventHandler(async (event: NewMessageEvent) => {
    if (!event.isPrivate || !/^\s*\/?(стоп|stop)[\s.!]*$/i.test(event.message.message ?? "")) return;
    const from = await event.message.getSender();
    if (!(from instanceof Api.User)) return;
    const known =
      (await optOut({ telegramId: BigInt(from.id.toString()) })) ||
      (!!from.username && (await optOut({ username: from.username.toLowerCase() }))) ||
      (!!from.phone && (await optOut({ phone: from.phone })));
    if (known) await event.message.respond({ message: "Хорошо, больше не буду писать об этом." });
  }, new NewMessage({ incoming: true }));
}

if (process.argv.includes("--test")) {
  if (!client) console.log("Тестовый режим: ничего не отправлено. Для проверки задайте USERBOT_LIVE=1");
  else {
    await client.sendMessage("me", { message: "UserBot подключён. Это проверочное сообщение самому себе." });
    console.log("Проверочное сообщение отправлено в «Избранное» организатора");
  }
  process.exit(0);
}

let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => (stopping = true));
console.log(`UserBot запущен: ${live ? "НАСТОЯЩАЯ отправка" : "тестовый режим, ничего не отправляется"}`);
let beat = 0;
while (!stopping) {
  try {
    if (Date.now() - beat > 20_000) {
      await heartbeat(live ? "live" : "mock");
      beat = Date.now();
    }
    const r = await processNext("USERBOT", send);
    // отвечаем на SIGTERM быстро: длинная пауза разбита на короткие
    for (let left = r === "sent" ? PAUSE_MS : 3000; left > 0 && !stopping; left -= 1000) await sleep(Math.min(left, 1000));
  } catch (e) {
    console.error("Ошибка цикла:", e instanceof Error ? e.name : "unknown"); // без текста: в нём могут быть личные данные
    await sleep(5000);
  }
}
await client?.disconnect();
process.exit(0);
