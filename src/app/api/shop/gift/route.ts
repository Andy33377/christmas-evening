import type { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { fail, getMiniAppUser, json, rateLimited } from "@/lib/http";
import { readGift } from "@/lib/online/ticket";
import { acceptGift, ownedMask } from "@/lib/shop/service";
import { giftSchema } from "@/lib/validation";

/** Подарок, полученный на прогулке: верим не телефону, а подписи сервера прогулки, и только тому, кому подарили */
export async function POST(req: NextRequest) {
  const user = getMiniAppUser(req);
  if (!user) return fail(401, "unauthorized");
  if (rateLimited(`gift:${user.id}`, 20, 60_000)) return fail(429, "rate_limited");
  const body = giftSchema.safeParse(await req.json().catch(() => null));
  const gift = body.success && env.online ? readGift(body.data.receipt, user.id, env.online.secret) : null;
  if (!gift) return fail(400, "invalid_input");
  await acceptGift(user.id, gift);
  return json({ owned: await ownedMask(user.id) });
}
