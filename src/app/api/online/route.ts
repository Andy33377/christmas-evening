import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { fail, getMiniAppUser, getSeatAccess, json, rateLimited } from "@/lib/http";
import { createTicket, displayName, isGold } from "@/lib/online/ticket";
import { ownedMask } from "@/lib/shop/service";

/**
 * Пропуск в общую прогулку для тех, кому открыта рассадка. url: null — сервер прогулки не подключён, человек гуляет один.
 * Имена над головами — по тому же правилу, что и на местах: только участникам канала и если организатор включил показ имён.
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
  const settings = await prisma.eventSettings.findUnique({ where: { id: 1 }, select: { showNames: true } });
  const names = !!settings?.showNames;
  return json({ url: online.url, ticket: createTicket({ id: user.id, name: names ? displayName(user.first_name, user.last_name) : "", sees: names && access === "member", owns: await ownedMask(user.id), gold: isGold(user.username) }, online.secret) });
}
