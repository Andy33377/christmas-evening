import { createHmac } from "node:crypto";

/**
 * Регистрирует вебхук бота при production-сборке на Vercel.
 * Ошибка не валит сборку: сайт работает, не будет только входа через бота.
 */
const { VERCEL_ENV, VERCEL_PROJECT_PRODUCTION_URL, TELEGRAM_BOT_TOKEN, SESSION_SECRET } = process.env;

if (VERCEL_ENV !== "production") {
  console.log("[set-webhook] skipped (not a production build)");
} else if (!VERCEL_PROJECT_PRODUCTION_URL || !TELEGRAM_BOT_TOKEN || !SESSION_SECRET) {
  console.warn("[set-webhook] skipped: missing env");
} else {
  const secret = createHmac("sha256", SESSION_SECRET).update("telegram-webhook").digest("hex");
  try {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: `https://${VERCEL_PROJECT_PRODUCTION_URL}/api/telegram/webhook`,
        secret_token: secret,
        allowed_updates: ["message", "callback_query", "my_chat_member", "pre_checkout_query"],
        // накопившееся не выбрасываем: среди него может быть сообщение об оплате
        drop_pending_updates: false,
      }),
    });
    const body = (await res.json()) as { ok: boolean; description?: string };
    console.log(body.ok ? "[set-webhook] ok" : `[set-webhook] failed: ${body.description}`);
  } catch (e) {
    console.warn("[set-webhook] failed:", e instanceof Error ? e.message : e);
  }
}
