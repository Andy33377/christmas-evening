import { adminRoute } from "@/lib/admin-route";
import { createGuest, listGuests } from "@/lib/guests/service";
import { fail, json } from "@/lib/http";
import { guestCreateSchema } from "@/lib/validation";

export const GET = adminRoute(async () => json(await listGuests()));

export const POST = adminRoute(async (req, adminId) => {
  const parsed = guestCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");
  return json(await createGuest(adminId, parsed.data));
});
