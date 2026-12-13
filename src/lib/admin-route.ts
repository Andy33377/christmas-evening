import type { NextRequest } from "next/server";
import { fail, getAdminId } from "@/lib/http";

type Handler<C> = (req: NextRequest, adminId: number, ctx: C) => Promise<Response>;

/** Обёртка: каждый админ-запрос проверяет сессию и права. */
export function adminRoute<C = unknown>(handler: Handler<C>) {
  return async (req: NextRequest, ctx: C) => {
    const adminId = await getAdminId(req);
    if (!adminId) return fail(401, "unauthorized");
    return handler(req, adminId, ctx);
  };
}

export const SEAT_ERROR_STATUS: Record<string, number> = {
  unknown_seat: 404,
  not_found: 404,
  reserved: 409,
  taken: 409,
};
