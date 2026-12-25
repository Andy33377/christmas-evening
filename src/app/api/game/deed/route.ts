import { body, gameRoute } from "@/lib/game/route";
import { finish, gameState } from "@/lib/game/service";
import { finishSchema } from "@/lib/validation";

/** Человек сделал что-то в зале */
export const POST = gameRoute("deed", 40, async (req, user) => {
  const parsed = finishSchema.safeParse(await body(req));
  if (!parsed.success) return { fault: "unknown" };
  const done = await finish(user.id, parsed.data.what);
  return "fault" in done ? done : { ...done, state: await gameState(user.id, user.first_name) };
});
