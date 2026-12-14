import { z } from "zod";
import { adminRoute } from "@/lib/admin-route";
import { lastChannelPostAt, publishChannelPost } from "@/lib/channel-post";
import { fail, json, rateLimited } from "@/lib/http";
import { botApi } from "@/lib/telegram/bot-api";

const schema = z.object({ text: z.string().trim().min(1).max(3000), openBooking: z.boolean() });

export const GET = adminRoute(async () => json({ lastPostAt: await lastChannelPostAt() }));

/** Опубликовать пост с кнопкой «Выбрать место» в закрытый канал. */
export const POST = adminRoute(async (req, adminId) => {
  if (rateLimited(`channel-post:${adminId}`, 3, 60_000)) return fail(429, "rate_limited");
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");

  const result = await publishChannelPost(adminId, parsed.data, {
    call: botApi,
    channelId: process.env.TELEGRAM_CHANNEL_ID ?? "",
    botUsername: process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? "",
  });
  if (result.ok) return json(result);
  return fail(result.error === "channel_not_set" ? 409 : 502, result.error);
});
