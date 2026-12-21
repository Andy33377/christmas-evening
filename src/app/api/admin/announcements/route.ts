import { adminRoute } from "@/lib/admin-route";
import { createAnnouncement, listAnnouncements } from "@/lib/announcements";
import { fail, json } from "@/lib/http";
import { announcementSchema } from "@/lib/validation";

export const GET = adminRoute(async () => json(await listAnnouncements()));

export const POST = adminRoute(async (req, adminId) => {
  const parsed = announcementSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");
  await createAnnouncement(adminId, parsed.data);
  return json({ ok: true });
});
