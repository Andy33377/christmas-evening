import { adminRoute } from "@/lib/admin-route";
import { deleteAnnouncement } from "@/lib/announcements";
import { fail, json } from "@/lib/http";
import { parseId } from "@/lib/validation";

export const DELETE = adminRoute<{ params: Promise<{ id: string }> }>(async (_req, adminId, { params }) => {
  const id = parseId((await params).id);
  if (!id) return fail(400, "invalid_input");
  await deleteAnnouncement(adminId, id);
  return json({ ok: true });
});
