import { gameRoute } from "@/lib/game/route";
import { playerCard } from "@/lib/game/service";

/** Карточка игрока по нику: то, что и так видно в зале */
export const GET = gameRoute("player", 60, async (req) => (await playerCard((req.nextUrl.searchParams.get("nick") ?? "").slice(0, 60))) ?? { fault: "unknown" });
