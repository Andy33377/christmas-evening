import { getAdminOverview } from "@/lib/booking/admin";
import { adminRoute } from "@/lib/admin-route";
import { json } from "@/lib/http";

export const GET = adminRoute(
  async (_req, _adminId, _ctx, role) => {
    const overview = await getAdminOverview();
    // «Только аналитика» получает числа, но не имена на местах и не заметки к резерву
    return json({ ...overview, seats: role === "VIEWER" ? [] : overview.seats, role });
  },
  { roles: ["VIEWER", "ADMIN", "SUPERADMIN"] },
);
