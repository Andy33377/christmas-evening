import { getAdminOverview, getAdminRole } from "@/lib/booking/admin";
import { adminRoute } from "@/lib/admin-route";
import { json } from "@/lib/http";

export const GET = adminRoute(async (_req, adminId) => {
  const [overview, role] = await Promise.all([getAdminOverview(), getAdminRole(adminId)]);
  return json({ ...overview, role });
});
