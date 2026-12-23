import { setBookingState, setOpensAt, setSeatingOption } from "@/lib/booking/admin";
import { adminRoute } from "@/lib/admin-route";
import { fail, json } from "@/lib/http";
import { opensAtSchema, settingsSchema, stateSchema } from "@/lib/validation";

export const POST = adminRoute(async (req, adminId) => {
  const parsed = stateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");
  await setBookingState(adminId, parsed.data.state);
  return json({ ok: true });
});

export const PATCH = adminRoute(async (req, adminId) => {
  const body = await req.json().catch(() => null);
  const time = opensAtSchema.safeParse(body);
  if (time.success) {
    await setOpensAt(adminId, time.data.opensAt ? new Date(time.data.opensAt) : null);
    return json({ ok: true });
  }
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) return fail(400, "invalid_input");
  await setSeatingOption(adminId, parsed.data);
  return json({ ok: true });
});
