import { adminRoute } from "@/lib/admin-route";
import * as friend from "@/lib/friend/service";
import { fail, json } from "@/lib/http";
import { friendActionSchema } from "@/lib/validation";

export const GET = adminRoute(async (_req, adminId) => json({ ...(await friend.getFriendAdminState()), me: String(adminId) }));

export const POST = adminRoute(async (req, adminId) => {
  const parsed = friendActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");
  const a = parsed.data;
  const run = () => {
    switch (a.action) {
      case "generate":
        return friend.generateRound(adminId);
      case "publish":
        return friend.publishRound(adminId);
      case "archive":
        return friend.archiveRound(adminId);
      case "withdraw":
        return friend.withdrawPlayer(adminId, a.participantId);
      case "add_late":
        return friend.addLatePlayer(adminId, a.participantId, a.force);
      case "exclude":
        return friend.setExclusion(adminId, a.a, a.b, a.mutual);
      case "unexclude":
        return friend.removeExclusion(adminId, a.id);
      case "tag":
        return friend.tagUnmarked(adminId, a.ids, a.gender);
      case "rule":
        return friend.setNoMalePairs(adminId, a.on);
      case "trial":
        return friend.startTrial(adminId, a.giver, a.receiver);
      case "trial_end":
        return friend.endTrial(adminId);
    }
  };
  const result = await run();
  return result.ok ? json(result) : fail(409, result.error);
});
