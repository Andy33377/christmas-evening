import { adminRoute } from "@/lib/admin-route";
import { getAdminRole } from "@/lib/booking/admin";
import { revealPairs } from "@/lib/friend/service";
import { fail, json } from "@/lib/http";

/** Раскрыть все пары. Только SUPERADMIN; POST — потому что просмотр пишется в журнал. */
export const POST = adminRoute(async (_req, adminId) => {
  if ((await getAdminRole(adminId)) !== "SUPERADMIN") return fail(403, "superadmin_only");
  return json(await revealPairs(adminId));
});
