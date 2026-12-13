import { listParticipants } from "@/lib/booking/admin";
import { adminRoute } from "@/lib/admin-route";
import { json } from "@/lib/http";

export const GET = adminRoute(async (req) => {
  const q = req.nextUrl.searchParams.get("q")?.slice(0, 100) ?? "";
  return json(await listParticipants(q));
});
