import { createHmac, timingSafeEqual } from "node:crypto";

export type TelegramUser = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
};

export class InitDataError extends Error {
  constructor(public reason: "missing" | "bad_hash" | "expired" | "bad_user") {
    super(`initData: ${reason}`);
  }
}

function safeEqualHex(a: string, b: string): boolean {
  if (!/^[0-9a-f]+$/i.test(a) || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

export function signInitData(params: Record<string, string>, botToken: string): string {
  const dataCheckString = Object.keys(params)
    .filter((k) => k !== "hash")
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("\n");
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  return createHmac("sha256", secret).update(dataCheckString).digest("hex");
}

/**
 * Проверка Telegram Mini App initData по документации:
 * https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export function validateInitData(
  raw: string | null | undefined,
  botToken: string,
  { maxAgeSeconds = 24 * 60 * 60, now = Date.now() }: { maxAgeSeconds?: number; now?: number } = {},
): TelegramUser {
  if (!raw) throw new InitDataError("missing");
  const params = Object.fromEntries(new URLSearchParams(raw));
  const hash = params.hash;
  if (!hash) throw new InitDataError("missing");

  if (!safeEqualHex(hash, signInitData(params, botToken))) throw new InitDataError("bad_hash");

  const authDate = Number(params.auth_date);
  if (!Number.isFinite(authDate) || now / 1000 - authDate > maxAgeSeconds) {
    throw new InitDataError("expired");
  }

  let user: TelegramUser;
  try {
    user = JSON.parse(params.user ?? "");
  } catch {
    throw new InitDataError("bad_user");
  }
  if (!user || !Number.isSafeInteger(user.id) || user.id <= 0) throw new InitDataError("bad_user");
  return user;
}
