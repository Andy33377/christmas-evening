import { reserveSeat, unreserveSeat } from "@/lib/booking/admin";
import { adminRoute, SEAT_ERROR_STATUS } from "@/lib/admin-route";
import { fail, json } from "@/lib/http";
import { reserveSchema, seatIdSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

/** Зарезервировать свободное место. */
export const POST = adminRoute<Ctx>(async (req, adminId, ctx) => {
  const seat = seatIdSchema.safeParse((await ctx.params).id);
  const body = reserveSchema.safeParse((await req.json().catch(() => ({}))) ?? {});
  if (!seat.success || !body.success) return fail(400, "invalid_input");
  const r = await reserveSeat(adminId, seat.data, body.data.note);
  return r.ok ? json(r) : fail(SEAT_ERROR_STATUS[r.error], r.error);
});

/** Снять резерв. */
export const DELETE = adminRoute<Ctx>(async (_req, adminId, ctx) => {
  const seat = seatIdSchema.safeParse((await ctx.params).id);
  if (!seat.success) return fail(400, "invalid_input");
  const r = await unreserveSeat(adminId, seat.data);
  return r.ok ? json(r) : fail(404, r.error);
});
