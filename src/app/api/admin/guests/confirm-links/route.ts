import { adminRoute } from "@/lib/admin-route";
import { confirmMatchingLinks } from "@/lib/guests/link";
import { json } from "@/lib/http";

export const POST = adminRoute(async (_req, adminId) => json(await confirmMatchingLinks(adminId)));
