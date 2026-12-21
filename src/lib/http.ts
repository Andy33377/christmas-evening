import type { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { InitDataError, validateInitData, type TelegramUser } from "@/lib/telegram/init-data";
import { checkChannelMembership, type MembershipResult } from "@/lib/telegram/membership";
import { isAdmin } from "@/lib/booking/admin";

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export const fail = (status: number, error: string) => json({ error }, status);

export const file = (f: { data: Buffer; filename: string; contentType: string }) =>
  new Response(new Uint8Array(f.data), {
    headers: { "Content-Type": f.contentType, "Content-Disposition": `attachment; filename="${f.filename}"`, "Cache-Control": "no-store" },
  });

/** Участник Mini App: заголовок `Authorization: tma <initData>`. */
export function getMiniAppUser(req: NextRequest): TelegramUser | null {
  const header = req.headers.get("authorization") ?? "";
  const raw = header.startsWith("tma ") ? header.slice(4) : "";
  if (!raw) {
    const devId = env.devTelegramId;
    return devId ? { id: devId, first_name: "Dev", last_name: "User" } : null;
  }
  try {
    return validateInitData(raw, env.botToken);
  } catch (e) {
    if (e instanceof InitDataError) return null;
    throw e;
  }
}

/** "preview" — канал ещё не задан: смотреть можно всем, бронировать нельзя. */
export async function getMembership(user: TelegramUser): Promise<MembershipResult | "preview"> {
  if (env.devTelegramId === user.id) return "member";
  const channelId = env.channelId;
  if (!channelId) return "preview";
  return checkChannelMembership(user.id, { botToken: env.botToken, channelId, apiBase: env.telegramApiBase });
}

/**
 * Администратор: подписанная cookie (вход через сайт) или initData Telegram (админка открыта
 * внутри Telegram). В обоих случаях Telegram ID проверяется по таблице Admin на каждом запросе.
 */
export async function getAdminId(req: NextRequest): Promise<number | null> {
  let id = verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value, env.sessionSecret);
  if (!id && req.headers.get("authorization")?.startsWith("tma ")) id = getMiniAppUser(req)?.id ?? null;
  if (!id) return null;
  return (await isAdmin(id)) ? id : null;
}

/**
 * Простое ограничение частоты в памяти инстанса — защищает от «залипшей» кнопки и спама
 * с одного аккаунта. Глобальный лимит по IP настраивается в Vercel Firewall (см. README).
 */
const buckets = new Map<string, { count: number; resetAt: number }>();
export function rateLimited(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 5000) for (const [k, v] of buckets) if (v.resetAt < now) buckets.delete(k);
    return false;
  }
  b.count++;
  return b.count > limit;
}
