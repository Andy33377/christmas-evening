import "dotenv/config";
import { writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import { LogLevel } from "telegram/extensions/Logger.js";
import { encryptSession, requireEnv } from "./session.mjs";

/**
 * Первичный вход аккаунта организатора. Запускает сам организатор у себя: npm run userbot:login
 * Код и пароль вводятся в терминале, никуда не записываются и на экран не выводятся.
 */
const key = requireEnv("USERBOT_SESSION_KEY", 16);
let muted = false;
const rl = createInterface({
  input: process.stdin,
  output: new Writable({
    write(chunk, _enc, cb) {
      if (!muted) process.stdout.write(chunk);
      cb();
    },
  }),
  terminal: true,
});
const ask = (q: string) => rl.question(q);
const askHidden = async (q: string) => {
  process.stdout.write(q);
  muted = true;
  const a = await rl.question("");
  muted = false;
  process.stdout.write("\n");
  return a;
};

const session = new StringSession("");
const client = new TelegramClient(session, Number(requireEnv("TELEGRAM_API_ID")), requireEnv("TELEGRAM_API_HASH"), { connectionRetries: 3 });
client.setLogLevel(LogLevel.NONE);
await client.start({
  phoneNumber: () => ask("Телефон организатора (+373…): "),
  phoneCode: () => askHidden("Код из Telegram: "),
  password: () => askHidden("Пароль двухфакторной защиты: "),
  onError: (e) => {
    console.error("Ошибка входа:", e.message);
    return Promise.resolve(false);
  },
});
const encrypted = encryptSession(session.save(), key);
if (process.env.USERBOT_SESSION_OUT) {
  // setup.sh сам допишет строку в .env.userbot
  writeFileSync(process.env.USERBOT_SESSION_OUT, encrypted, { mode: 0o600 });
  console.log("\nВход выполнен.");
} else {
  console.log("\nГотово. Добавьте строку в переменные окружения сервера UserBot (не в Git):\n");
  console.log(`USERBOT_SESSION="${encrypted}"`);
}
rl.close();
await client.disconnect();
process.exit(0);
