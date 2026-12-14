import { z } from "zod";
import { listParticipants } from "@/lib/booking/admin";
import { adminRoute } from "@/lib/admin-route";
import { env } from "@/lib/env";
import { buildExport } from "@/lib/export";
import { fail, json, rateLimited } from "@/lib/http";

const schema = z.object({ format: z.enum(["xlsx", "pdf"]) });

/**
 * Экспорт внутри Telegram: скачивание файлов в Mini App работает не везде,
 * поэтому бот присылает файл администратору в личный чат.
 */
export const POST = adminRoute(async (req, adminId) => {
  if (rateLimited(`export:${adminId}`, 10, 60_000)) return fail(429, "rate_limited");
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");

  const file = await buildExport(parsed.data.format, await listParticipants());
  const form = new FormData();
  form.set("chat_id", String(adminId));
  form.set("document", new Blob([new Uint8Array(file.data)], { type: file.contentType }), file.filename);

  try {
    const res = await fetch(`${env.telegramApiBase}/bot${env.botToken}/sendDocument`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json()) as { ok: boolean; error_code?: number };
    if (body.ok) return json({ ok: true });
    // 403 — админ ещё не запускал бота (или заблокировал его)
    return fail(body.error_code === 403 ? 409 : 502, body.error_code === 403 ? "bot_blocked" : "send_failed");
  } catch {
    return fail(502, "send_failed");
  }
});
