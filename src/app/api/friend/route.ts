import type { NextRequest } from "next/server";
import { getMyFriend } from "@/lib/friend/service";
import { fail, getMiniAppUser, json } from "@/lib/http";

/** Только собственный результат: участник определяется подписанным initData, id в запросе не принимается. */
export async function GET(req: NextRequest) {
  const user = getMiniAppUser(req);
  return user ? json(await getMyFriend(user)) : fail(401, "unauthorized");
}
