import { adminRoute } from "@/lib/admin-route";
import { buildPairsExport } from "@/lib/export";
import { revealPairs } from "@/lib/friend/service";
import { file } from "@/lib/http";

/** Выгрузка пар Тайного друга: только SUPERADMIN, пишется в журнал, отдельно от экспорта гостей. */
export const POST = adminRoute(async (_req, adminId) => {
  return file(await buildPairsExport(await revealPairs(adminId)));
}, { roles: ["SUPERADMIN"] });
