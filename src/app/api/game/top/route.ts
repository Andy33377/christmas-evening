import { gameRoute } from "@/lib/game/route";
import { leaderboard } from "@/lib/game/service";
import { periodSchema } from "@/lib/validation";

export const GET = gameRoute("top", 40, (req, user) => leaderboard(user.id, periodSchema.catch("all").parse(req.nextUrl.searchParams.get("period"))));
