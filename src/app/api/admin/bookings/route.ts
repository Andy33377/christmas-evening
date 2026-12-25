import { cancelAllBookings } from "@/lib/booking/admin";
import { adminRoute } from "@/lib/admin-route";
import { json } from "@/lib/http";

/** Освободить все занятые места. */
export const DELETE = adminRoute(async (_req, adminId) => json(await cancelAllBookings(adminId)));
