import type { NextRequest } from "next/server";
import { createLoginRequest } from "@/lib/admin-login";
import { fail, json, rateLimited } from "@/lib/http";

/** Начало входа на сайт: секрет для QR-кода и ссылка в бота. */
export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (rateLimited(`login-start:${ip}`, 20, 60_000)) return fail(429, "rate_limited");
  const nonce = await createLoginRequest();
  const bot = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? "";
  return json({ nonce, link: `https://t.me/${bot}?start=login_${nonce}` });
}
