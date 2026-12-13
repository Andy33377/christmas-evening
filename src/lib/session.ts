import { createHmac, timingSafeEqual } from "node:crypto";

/** Подписанная сессия администратора: base64url(payload).base64url(hmac). Без хранения на сервере. */
type Payload = { tid: number; exp: number };

export const SESSION_COOKIE = "ce_admin";
export const SESSION_TTL_SECONDS = 12 * 60 * 60;

function hmac(data: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(data).digest();
}

export function createSessionToken(
  telegramId: number,
  secret: string,
  now = Date.now(),
  ttlSeconds = SESSION_TTL_SECONDS,
): string {
  const payload: Payload = { tid: telegramId, exp: Math.floor(now / 1000) + ttlSeconds };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${hmac(body, secret).toString("base64url")}`;
}

export function verifySessionToken(token: string | undefined, secret: string, now = Date.now()): number | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = hmac(body, secret);
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as Payload;
    if (!Number.isSafeInteger(payload.tid) || payload.exp < now / 1000) return null;
    return payload.tid;
  } catch {
    return null;
  }
}
