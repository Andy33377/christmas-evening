function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

export const env = {
  get botToken() {
    return required("TELEGRAM_BOT_TOKEN");
  },
  get channelId() {
    return required("TELEGRAM_CHANNEL_ID");
  },
  get sessionSecret() {
    const s = required("SESSION_SECRET");
    if (s.length < 32) throw new Error("SESSION_SECRET must be at least 32 chars");
    return s;
  },
  /** Адрес Bot API. Меняется только для E2E-тестов с локальной заглушкой. */
  get telegramApiBase() {
    return process.env.TELEGRAM_API_BASE || "https://api.telegram.org";
  },
  /** Только для локальной разработки вне Telegram. В production игнорируется. */
  get devTelegramId(): number | null {
    if (process.env.NODE_ENV === "production") return null;
    const v = Number(process.env.DEV_TELEGRAM_ID);
    return Number.isSafeInteger(v) && v > 0 ? v : null;
  },
};
