import { body, gameRoute } from "@/lib/game/route";
import { answerQuestion, gameState, nextQuestion } from "@/lib/game/service";
import { answerSchema } from "@/lib/validation";

export const GET = gameRoute("quiz", 60, (_req, user) => nextQuestion(user.id));

export const POST = gameRoute("answer", 40, async (req, user) => {
  const parsed = answerSchema.safeParse(await body(req));
  if (!parsed.success) return { fault: "unknown" };
  const result = await answerQuestion(user.id, parsed.data.id, parsed.data.option);
  return "fault" in result ? result : { ...result, state: await gameState(user.id, user.first_name) };
});
