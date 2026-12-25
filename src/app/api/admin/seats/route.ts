import { setReserved } from "@/lib/booking/admin";
import { adminRoute } from "@/lib/admin-route";
import { fail, json } from "@/lib/http";
import { seatsSchema } from "@/lib/validation";

/** Занять несколько выбранных мест разом (резерв организатора) или снять с них резерв. */
export const POST = adminRoute(async (req, adminId) => {
  const parsed = seatsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");
  const { seatIds, reserved, note } = parsed.data;
  const r = await setReserved(adminId, seatIds, reserved, note);
  return r.ok ? json(r) : fail(404, r.error);
});
