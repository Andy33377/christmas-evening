import { setBookingState, setShowNames } from "@/lib/booking/admin";
import { adminRoute } from "@/lib/admin-route";
import { fail, json } from "@/lib/http";
import { settingsSchema, stateSchema } from "@/lib/validation";

export const POST = adminRoute(async (req, adminId) => {
  const parsed = stateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");
  await setBookingState(adminId, parsed.data.state);
  return json({ ok: true });
});

export const PATCH = adminRoute(async (req, adminId) => {
  const parsed = settingsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");
  await setShowNames(adminId, parsed.data.showNames);
  return json({ ok: true });
});
