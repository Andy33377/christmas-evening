import type { NextRequest } from "next/server";
import { fail, getMiniAppUser, json, rateLimited } from "@/lib/http";
import { botApi } from "@/lib/telegram/bot-api";
import { createInvoice } from "@/lib/tithe/service";
import { titheSchema } from "@/lib/validation";

/** Счёт на десятину. Звёзды списывает сам Telegram, после того как человек подтвердит оплату в его окне. */
export async function POST(req: NextRequest) {
  const user = getMiniAppUser(req);
  if (!user) return fail(401, "unauthorized");
  if (rateLimited(`tithe:${user.id}`, 10, 60_000)) return fail(429, "rate_limited");
  const body = titheSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, "invalid_input");
  const link = await createInvoice(body.data.stars, botApi);
  return link ? json({ link }) : fail(502, "telegram_unavailable");
}
