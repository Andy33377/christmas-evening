import type { NextRequest } from "next/server";
import { fail, getMembership, getMiniAppUser, json } from "@/lib/http";

/** Вход в Mini App: подлинность initData + членство в закрытом канале (или режим предпросмотра). */
export async function GET(req: NextRequest) {
  const user = getMiniAppUser(req);
  if (!user) return fail(401, "unauthorized");
  const membership = await getMembership(user);
  if (membership === "not_member") return fail(403, "not_member");
  if (membership === "unavailable") return fail(503, "membership_unavailable");
  return json({
    id: user.id,
    firstName: user.first_name ?? "",
    lastName: user.last_name ?? "",
    preview: membership === "preview",
  });
}
