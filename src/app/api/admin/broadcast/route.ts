import { adminRoute } from "@/lib/admin-route";
import * as broadcast from "@/lib/broadcast/service";
import { fail, json, rateLimited } from "@/lib/http";
import { broadcastSchema } from "@/lib/validation";

export const GET = adminRoute(async () => json(await broadcast.getBroadcastState()));

/** Рассылка всем, кто открывал бота. Уходит только по нажатию администратора. */
export const POST = adminRoute(async (req, adminId) => {
  const parsed = broadcastSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");
  const a = parsed.data;
  // картинку Telegram скачивает сам, поэтому адрес нужен открытый — рабочий, а не адрес отдельной сборки
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const origin = host ? `https://${host}` : req.nextUrl.origin;
  switch (a.action) {
    case "test": {
      if (rateLimited(`broadcast-test:${adminId}`, 10, 60_000)) return fail(429, "rate_limited");
      const r = await broadcast.testBroadcast(adminId, a.kind, a.body, origin);
      return r.ok ? json(r) : fail(409, r.error);
    }
    case "group": {
      const r = await broadcast.postToGroup(adminId, a.kind, a.body, origin);
      return r.ok ? json(r) : fail(409, r.error);
    }
    case "start": {
      const r = await broadcast.startBroadcast(adminId, a.kind, a.body);
      return r.ok ? json(r) : fail(409, r.error);
    }
    case "send":
      return json(await broadcast.sendBroadcast(origin));
    case "cancel":
      return json(await broadcast.cancelBroadcast(adminId));
  }
});
