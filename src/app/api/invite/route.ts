import type { NextRequest } from "next/server";
import { z } from "zod";
import { redeemInvitation } from "@/lib/guests/link";
import { fail, getMiniAppUser, json, rateLimited } from "@/lib/http";

const schema = z.object({ token: z.string().max(64) });

/** Открытие персональной ссылки. */
export async function POST(req: NextRequest) {
  const user = getMiniAppUser(req);
  if (!user) return fail(401, "unauthorized");
  if (rateLimited(`invite:${user.id}`, 10, 60_000)) return fail(429, "rate_limited");
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");
  return json({ result: await redeemInvitation(parsed.data.token, user) });
}
