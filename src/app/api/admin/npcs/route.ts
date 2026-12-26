import { adminRoute } from "@/lib/admin-route";
import { castNpc, listNpcs } from "@/lib/game/npc-service";
import { fail, json } from "@/lib/http";
import { npcSchema } from "@/lib/validation";

/** Персонажи зала и люди, которые за них играют */
export const GET = adminRoute(async () => json(await listNpcs()));

export const POST = adminRoute(async (req, adminId) => {
  const parsed = npcSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_usernames");
  await castNpc(adminId, parsed.data.npc, parsed.data.username);
  return json({ ok: true });
});
