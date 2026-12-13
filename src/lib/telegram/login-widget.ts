import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type LoginWidgetData = Record<string, string>;

export function signLoginWidget(data: LoginWidgetData, botToken: string): string {
  const checkString = Object.keys(data)
    .filter((k) => k !== "hash")
    .sort()
    .map((k) => `${k}=${data[k]}`)
    .join("\n");
  const secret = createHash("sha256").update(botToken).digest();
  return createHmac("sha256", secret).update(checkString).digest("hex");
}

/**
 * Проверка данных Telegram Login Widget:
 * https://core.telegram.org/widgets/login#checking-authorization
 * Возвращает Telegram ID или null.
 */
export function validateLoginWidget(
  data: LoginWidgetData,
  botToken: string,
  { maxAgeSeconds = 10 * 60, now = Date.now() }: { maxAgeSeconds?: number; now?: number } = {},
): number | null {
  const { hash } = data;
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) return null;
  const expected = signLoginWidget(data, botToken);
  if (!timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(expected, "hex"))) return null;

  const authDate = Number(data.auth_date);
  if (!Number.isFinite(authDate) || now / 1000 - authDate > maxAgeSeconds) return null;

  const id = Number(data.id);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
