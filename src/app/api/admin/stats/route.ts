import { adminRoute } from "@/lib/admin-route";
import { json } from "@/lib/http";
import { getStats } from "@/lib/stats";

export const GET = adminRoute(async () => json(await getStats()), { roles: ["VIEWER", "ADMIN", "SUPERADMIN"] });
