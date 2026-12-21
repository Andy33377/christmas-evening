import type { NextRequest } from "next/server";
import { openMyFriend } from "@/lib/friend/service";
import { fail, getMiniAppUser, json, rateLimited } from "@/lib/http";

export async function POST(req: NextRequest) {
  const user = getMiniAppUser(req);
  if (!user) return fail(401, "unauthorized");
  if (rateLimited(`friend:${user.id}`, 20, 60_000)) return fail(429, "rate_limited");
  return json(await openMyFriend(user));
}
