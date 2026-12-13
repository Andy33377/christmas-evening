import { NextResponse, type NextRequest } from "next/server";
import { isAdmin } from "@/lib/booking/admin";
import { env } from "@/lib/env";
import { fail, rateLimited } from "@/lib/http";
import { createSessionToken, SESSION_COOKIE, SESSION_TTL_SECONDS } from "@/lib/session";
import { validateLoginWidget } from "@/lib/telegram/login-widget";

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (rateLimited(`login:${ip}`, 10, 60_000)) return fail(429, "rate_limited");

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return fail(400, "invalid_input");
  const data = Object.fromEntries(Object.entries(body).map(([k, v]) => [k, String(v)]));

  const telegramId = validateLoginWidget(data, env.botToken);
  if (!telegramId) return fail(401, "bad_signature");
  if (!(await isAdmin(telegramId))) return fail(403, "not_admin");

  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, createSessionToken(telegramId, env.sessionSecret), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return res;
}
