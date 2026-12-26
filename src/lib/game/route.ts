import type { NextRequest } from "next/server";
import { fail, getMiniAppUser, json, rateLimited } from "@/lib/http";
import type { TelegramUser } from "@/lib/telegram/init-data";
import type { Fault } from "./service";

const STATUS: Record<Fault, number> = { blocked: 403, no_player: 409, nick_bad: 400, nick_taken: 409, unknown: 400, too_early: 409, poor: 409, done: 409, not_member: 403, membership_unavailable: 503, photo_bad: 400, no_chat: 409, send_failed: 502 };

/** Общее для запросов игры: кто пришёл, не слишком ли часто, и как ответить на отказ */
export function gameRoute(name: string, perMinute: number, handler: (req: NextRequest, user: TelegramUser) => Promise<object>) {
  return async (req: NextRequest) => {
    const user = getMiniAppUser(req);
    if (!user) return fail(401, "unauthorized");
    if (rateLimited(`game-${name}:${user.id}`, perMinute, 60_000)) return fail(429, "rate_limited");
    const answer = await handler(req, user);
    if ("fault" in answer) return fail(STATUS[answer.fault as Fault], answer.fault as string);
    return json(answer);
  };
}
export const body = (req: NextRequest) => req.json().catch(() => null);
