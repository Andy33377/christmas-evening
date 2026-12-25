import type { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { walker } from "@/lib/game/service";
import { fail, getMiniAppUser, getSeatAccess, json, rateLimited } from "@/lib/http";
import { createTicket, isGold } from "@/lib/online/ticket";
import { ownedMask } from "@/lib/shop/service";

/**
 * Пропуск в общую прогулку для тех, кому открыта рассадка. url: null — сервер прогулки не подключён, человек гуляет один.
 * Над головой — ник из меню перед входом: человек выбрал его сам и знает, что ник видят все в зале. Настоящего имени здесь нет.
 */
export async function GET(req: NextRequest) {
  const user = getMiniAppUser(req);
  if (!user) return fail(401, "unauthorized");
  const online = env.online;
  if (!online) return json({ url: null });
  if (rateLimited(`online:${user.id}`, 20, 60_000)) return fail(429, "rate_limited");
  const access = await getSeatAccess(user);
  if (access === "not_member") return fail(403, "not_member");
  if (access === "unavailable") return fail(503, "membership_unavailable");
  const player = await walker(user.id);
  if (player?.blocked) return fail(403, "blocked");
  return json({ url: online.url, ticket: createTicket({ id: user.id, name: player?.nick ?? "", sees: true, owns: await ownedMask(user.id), gold: isGold(user.username) }, online.secret) });
}
