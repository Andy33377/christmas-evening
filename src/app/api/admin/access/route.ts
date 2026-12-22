import { grantAccess, listAccess, revokeAccess } from "@/lib/access";
import { adminRoute } from "@/lib/admin-route";
import { fail, json } from "@/lib/http";
import { grantSchema, revokeSchema } from "@/lib/validation";

/** Кто входит в админку. Только главный администратор, изменения пишутся в журнал. */
const only = { roles: ["SUPERADMIN" as const] };

export const GET = adminRoute(async () => json(await listAccess()), only);

export const POST = adminRoute(async (req, adminId) => {
  const parsed = grantSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_usernames");
  return json({ added: await grantAccess(adminId, parsed.data.usernames, parsed.data.role) });
}, only);

export const DELETE = adminRoute(async (req, adminId) => {
  const parsed = revokeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");
  return (await revokeAccess(adminId, parsed.data)) ? json({ ok: true }) : fail(404, "not_found");
}, only);
