import { adminRoute } from "@/lib/admin-route";
import { confirmLink, issueInvite, unlink } from "@/lib/guests/link";
import { deleteGuest, updateGuest } from "@/lib/guests/service";
import { fail, json } from "@/lib/http";
import { guestActionSchema, guestPatchSchema, parseId } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };
const reply = (r: { ok: boolean; error?: string }) => (r.ok ? json(r) : fail(r.error === "not_found" ? 404 : 409, r.error!));

export const PATCH = adminRoute<Ctx>(async (req, adminId, { params }) => {
  const id = parseId((await params).id);
  const parsed = guestPatchSchema.safeParse(await req.json().catch(() => null));
  if (!id || !parsed.success) return fail(400, "invalid_input");
  return reply(await updateGuest(adminId, id, parsed.data));
});

export const DELETE = adminRoute<Ctx>(async (_req, adminId, { params }) => {
  const id = parseId((await params).id);
  return id ? reply(await deleteGuest(adminId, id)) : fail(400, "invalid_input");
});

export const POST = adminRoute<Ctx>(async (req, adminId, { params }) => {
  const id = parseId((await params).id);
  const parsed = guestActionSchema.safeParse(await req.json().catch(() => null));
  if (!id || !parsed.success) return fail(400, "invalid_input");
  return reply(await { confirm_link: confirmLink, unlink, invite: issueInvite }[parsed.data.action](adminId, id));
});
