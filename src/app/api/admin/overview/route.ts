import { getAdminOverview } from "@/lib/booking/admin";
import { adminRoute } from "@/lib/admin-route";
import { json } from "@/lib/http";

export const GET = adminRoute(async () => json(await getAdminOverview()));
