import { getSeatAccess } from "@/lib/http";
import { isGold } from "@/lib/online/ticket";
import { body, gameRoute } from "@/lib/game/route";
import { gameState, savePlayer } from "@/lib/game/service";
import { playerSchema } from "@/lib/validation";

/** Мой игрок: ник, опыт, что уже сделано */
export const GET = gameRoute("state", 40, (_req, user) => gameState(user.id, user.first_name));

/** Ник и персонаж из меню перед входом. Доступ тот же, что к рассадке */
export const POST = gameRoute("save", 20, async (req, user) => {
  const parsed = playerSchema.safeParse(await body(req));
  if (!parsed.success) return { fault: "nick_bad" };
  const access = await getSeatAccess(user);
  if (access === "not_member") return { fault: "not_member" };
  if (access === "unavailable") return { fault: "membership_unavailable" };
  const saved = await savePlayer(user.id, parsed.data.nick, parsed.data.hero, isGold(user.username));
  return "fault" in saved ? saved : { ...saved, state: await gameState(user.id, user.first_name) };
});
