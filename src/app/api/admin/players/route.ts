import { adminRoute } from "@/lib/admin-route";
import { listPlayers } from "@/lib/game/service";
import { json } from "@/lib/http";

export const GET = adminRoute(async () => json(await listPlayers()));
