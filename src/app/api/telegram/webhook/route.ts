import type { NextRequest } from "next/server";
import { handleBotUpdate } from "@/lib/admin-login";
import { env } from "@/lib/env";
import { botApi, isValidWebhookSecret } from "@/lib/telegram/bot-api";

/** Вебхук бота. Принимаем только запросы с секретом, который знает Telegram. */
export async function POST(req: NextRequest) {
  if (!isValidWebhookSecret(req.headers.get("x-telegram-bot-api-secret-token"), env.sessionSecret)) {
    return new Response("forbidden", { status: 403 });
  }
  const update = await req.json().catch(() => null);
  if (update) {
    try {
      await handleBotUpdate(update, botApi, process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? "");
    } catch (e) {
      console.error("[webhook]", e instanceof Error ? e.message : e);
    }
  }
  // Всегда 200, иначе Telegram будет повторять доставку
  return new Response("ok");
}
