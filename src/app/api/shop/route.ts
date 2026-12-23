import type { NextRequest } from "next/server";
import { fail, getMiniAppUser, json, rateLimited } from "@/lib/http";
import { ITEMS } from "@/lib/shop/items";
import { createItemInvoice, ownedMask } from "@/lib/shop/service";
import { botApi } from "@/lib/telegram/bot-api";
import { shopSchema } from "@/lib/validation";

/** Что уже куплено */
export async function GET(req: NextRequest) {
  const user = getMiniAppUser(req);
  if (!user) return fail(401, "unauthorized");
  if (rateLimited(`shop-get:${user.id}`, 30, 60_000)) return fail(429, "rate_limited");
  return json({ owned: await ownedMask(user.id) });
}

/** Счёт на вещь; если она уже куплена — вместо счёта что есть у человека. Звёзды списывает сам Telegram, после того как человек подтвердит оплату в его окне. */
export async function POST(req: NextRequest) {
  const user = getMiniAppUser(req);
  if (!user) return fail(401, "unauthorized");
  if (rateLimited(`shop:${user.id}`, 10, 60_000)) return fail(429, "rate_limited");
  const body = shopSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail(400, "invalid_input");
  const owned = await ownedMask(user.id);
  if (owned & ITEMS.find((i) => i.id === body.data.item)!.bit) return json({ owned });
  const link = await createItemInvoice(body.data.item, botApi);
  return link ? json({ link }) : fail(502, "telegram_unavailable");
}
