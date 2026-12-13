import { cancelBooking, moveBooking } from "@/lib/booking/admin";
import { adminRoute, SEAT_ERROR_STATUS } from "@/lib/admin-route";
import { fail, json } from "@/lib/http";
import { moveSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

async function bookingId(ctx: Ctx) {
  const id = Number((await ctx.params).id);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Перенос участника на другое место. */
export const PATCH = adminRoute<Ctx>(async (req, adminId, ctx) => {
  const id = await bookingId(ctx);
  const parsed = moveSchema.safeParse(await req.json().catch(() => null));
  if (!id || !parsed.success) return fail(400, "invalid_input");
  const r = await moveBooking(adminId, id, parsed.data.seatId);
  return r.ok ? json(r) : fail(SEAT_ERROR_STATUS[r.error], r.error);
});

/** Отмена бронирования. */
export const DELETE = adminRoute<Ctx>(async (_req, adminId, ctx) => {
  const id = await bookingId(ctx);
  if (!id) return fail(400, "invalid_input");
  const r = await cancelBooking(adminId, id);
  return r.ok ? json(r) : fail(404, r.error);
});
