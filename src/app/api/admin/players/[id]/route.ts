import { adminRoute } from "@/lib/admin-route";
import { managePlayer } from "@/lib/game/service";
import { fail, json } from "@/lib/http";
import { playerActionSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

/** Закрыть игру, сбросить ник, наградить */
export const POST = adminRoute<Ctx>(async (req, adminId, { params }) => {
  const { id } = await params;
  const parsed = playerActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || !/^\d{1,18}$/.test(id)) return fail(400, "invalid_input");
  return (await managePlayer(adminId, BigInt(id), parsed.data)) ? json({ ok: true }) : fail(404, "not_found");
});
