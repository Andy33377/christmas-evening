import { adminRoute } from "@/lib/admin-route";
import { getAdminRole } from "@/lib/booking/admin";
import { buildPairsExport } from "@/lib/export";
import { revealPairs } from "@/lib/friend/service";
import { fail, file } from "@/lib/http";

/** Выгрузка пар Тайного друга: только SUPERADMIN, пишется в журнал, отдельно от экспорта гостей. */
export const POST = adminRoute(async (_req, adminId) => {
  if ((await getAdminRole(adminId)) !== "SUPERADMIN") return fail(403, "superadmin_only");
  return file(await buildPairsExport(await revealPairs(adminId)));
});
