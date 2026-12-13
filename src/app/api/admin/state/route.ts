import { setBookingState } from "@/lib/booking/admin";
import { adminRoute } from "@/lib/admin-route";
import { fail, json } from "@/lib/http";
import { stateSchema } from "@/lib/validation";

export const POST = adminRoute(async (req, adminId) => {
  const parsed = stateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");
  await setBookingState(adminId, parsed.data.state);
  return json({ ok: true });
});
