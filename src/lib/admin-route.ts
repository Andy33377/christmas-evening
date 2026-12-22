import type { NextRequest } from "next/server";
import type { AdminRole } from "@/generated/prisma/enums";
import { fail, getAdmin } from "@/lib/http";

type Handler<C> = (req: NextRequest, adminId: number, ctx: C, role: AdminRole) => Promise<Response>;

/**
 * Обёртка: каждый админ-запрос проверяет сессию и права.
 * По умолчанию роль «только аналитика» не пускает никуда: ей открывают маршрут явно.
 */
export function adminRoute<C = unknown>(handler: Handler<C>, { roles = ["ADMIN", "SUPERADMIN"] }: { roles?: AdminRole[] } = {}) {
  return async (req: NextRequest, ctx: C) => {
    const admin = await getAdmin(req);
    if (!admin) return fail(401, "unauthorized");
    if (!roles.includes(admin.role)) return fail(403, roles.includes("ADMIN") ? "viewer_only" : "superadmin_only");
    return handler(req, admin.id, ctx, admin.role);
  };
}

export const SEAT_ERROR_STATUS: Record<string, number> = {
  unknown_seat: 404,
  not_found: 404,
  reserved: 409,
  taken: 409,
};
