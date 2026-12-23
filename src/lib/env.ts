function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

export const env = {
  get botToken() {
    return required("TELEGRAM_BOT_TOKEN");
  },
  /**
   * ID закрытого канала или группы. Пока не задан (пусто или "0") — режим предпросмотра:
   * схему видит любой пользователь Telegram, бронировать нельзя.
   */
  get channelId(): string | null {
    const v = (process.env.TELEGRAM_CHANNEL_ID ?? "").trim();
    return /^-\d{5,}$/.test(v) || /^@\w{4,}$/.test(v) ? v : null;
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
  /** Сервер общей прогулки (server/online). Не настроен — каждый гуляет по залу один. */
  get online(): { url: string; secret: string } | null {
    const [url, secret] = [(process.env.ONLINE_URL ?? "").trim(), (process.env.ONLINE_SECRET ?? "").trim()];
    return /^wss?:\/\/\S+$/.test(url) && secret.length >= 32 ? { url, secret } : null;
  },
  /** Ники Telegram (без @, через запятую), которым в прогулке доступен жёлтый свитер */
  get goldHeroUsernames(): string[] {
    return (process.env.GOLD_HERO_USERNAMES ?? "")
      .split(",")
      .map((s) => s.trim().replace(/^@/, "").toLowerCase())
      .filter(Boolean);
  },
  /** Только для локальной разработки вне Telegram. В production игнорируется. */
  get devTelegramId(): number | null {
    if (process.env.NODE_ENV === "production") return null;
    const v = Number(process.env.DEV_TELEGRAM_ID);
    return Number.isSafeInteger(v) && v > 0 ? v : null;
  },
};
