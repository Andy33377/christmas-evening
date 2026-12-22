import type { NextRequest } from "next/server";
import { getPublicSeatMap } from "@/lib/booking/service";
import { fail, getMiniAppUser, getSeatAccess, json } from "@/lib/http";

/**
 * Схема зала (опрос каждые ~4 с). Имена сидящих видят только участники закрытого канала.
 * Членство кешируется на несколько минут, поэтому Telegram не опрашивается на каждый запрос.
 */
export async function GET(req: NextRequest) {
  const user = getMiniAppUser(req);
  if (!user) return fail(401, "unauthorized");
  const membership = await getSeatAccess(user);
  if (membership === "not_member") return fail(403, "not_member");
  // Предпросмотр или Telegram временно не отвечает — схема без имён, а не ошибка
  return json(await getPublicSeatMap(user.id, { withNames: membership === "member" }));
}
