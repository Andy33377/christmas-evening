import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

/** Вызов метода Bot API. Ошибки сети не бросает — возвращает { ok: false }. */
export async function botApi(method: string, payload: Record<string, unknown>) {
  try {
    const res = await fetch(`${env.telegramApiBase}/bot${env.botToken}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(method === "sendPhoto" ? 20_000 : 8000),
    });
    return (await res.json()) as { ok: boolean; error_code?: number; description?: string; result?: unknown; parameters?: { retry_after?: number; migrate_to_chat_id?: number } };
  } catch {
    return { ok: false, error_code: undefined, description: undefined, result: undefined, parameters: undefined };
  }
}

/**
 * Секрет вебхука: Telegram присылает его в заголовке X-Telegram-Bot-Api-Secret-Token.
 * Выводится из SESSION_SECRET, чтобы не заводить ещё одну переменную.
 */
export function webhookSecret(sessionSecret: string): string {
  return createHmac("sha256", sessionSecret).update("telegram-webhook").digest("hex");
}

export function isValidWebhookSecret(header: string | null, sessionSecret: string): boolean {
  const expected = Buffer.from(webhookSecret(sessionSecret));
  const given = Buffer.from(header ?? "");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
