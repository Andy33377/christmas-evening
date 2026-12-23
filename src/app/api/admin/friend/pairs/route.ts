import { adminRoute } from "@/lib/admin-route";
import { revealPairs } from "@/lib/friend/service";
import { json } from "@/lib/http";

/** Кто кому дарит. Видят все с полным доступом (не «только аналитика»); POST — потому что просмотр пишется в журнал. */
export const POST = adminRoute(async (_req, adminId) => {
  return json(await revealPairs(adminId));
});
