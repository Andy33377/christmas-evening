import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { pollLoginRequest } from "@/lib/admin-login";
import { env } from "@/lib/env";
import { fail, json, rateLimited } from "@/lib/http";
import { createSessionToken, SESSION_COOKIE, SESSION_TTL_SECONDS } from "@/lib/session";

const schema = z.object({ nonce: z.string().regex(/^[a-f0-9]{32}$/) });

/** Браузер опрашивает, подтвердил ли админ вход в боте. При успехе — cookie сессии. */
export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");
  if (rateLimited(`login-poll:${parsed.data.nonce}`, 120, 5 * 60_000)) return fail(429, "rate_limited");

  const result = await pollLoginRequest(parsed.data.nonce);
  if (result.status !== "approved") return json({ status: result.status });

  const res = NextResponse.json({ status: "approved" });
  res.cookies.set(SESSION_COOKIE, createSessionToken(result.telegramId, env.sessionSecret), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return res;
}
