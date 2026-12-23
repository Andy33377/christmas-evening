import { adminRoute } from "@/lib/admin-route";
import { getGroupPost, previewPost, sendGroupPost } from "@/lib/group-post";
import { fail, json, rateLimited } from "@/lib/http";
import { groupPostSchema } from "@/lib/validation";

export const GET = adminRoute(async () => json(await getGroupPost()));

/** Отправка только по нажатию администратора: себе для проверки или в подключённую группу. */
export const POST = adminRoute(async (req, adminId) => {
  if (rateLimited(`group-post:${adminId}`, 10, 60_000)) return fail(429, "rate_limited");
  const parsed = groupPostSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");
  const result = await (parsed.data.to === "me" ? previewPost : sendGroupPost)(adminId, parsed.data.text);
  return result.ok ? json(result) : fail(409, result.error);
});
