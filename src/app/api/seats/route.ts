import type { NextRequest } from "next/server";
import { getPublicSeatMap } from "@/lib/booking/service";
import { fail, getMiniAppUser, json } from "@/lib/http";

/** Статусы мест (опрос каждые ~4 с). Только статусы, без имён. */
export async function GET(req: NextRequest) {
  const user = getMiniAppUser(req);
  if (!user) return fail(401, "unauthorized");
  return json(await getPublicSeatMap(user.id));
}
