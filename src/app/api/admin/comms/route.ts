import { adminRoute } from "@/lib/admin-route";
import { botSender } from "@/lib/comms/bot-sender";
import * as comms from "@/lib/comms/service";
import { renderTemplate, unknownVars } from "@/lib/comms/templates";
import { fail, json, rateLimited } from "@/lib/http";
import { commsActionSchema } from "@/lib/validation";
import { botApi } from "@/lib/telegram/bot-api";

export const GET = adminRoute(async () => json(await comms.getCommsState()));

export const POST = adminRoute(async (req, adminId) => {
  const parsed = commsActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");
  const a = parsed.data;
  const reply = (r: { ok: boolean; error?: string }) => (r.ok ? json(r) : fail(409, r.error!));
  switch (a.action) {
    case "save_template":
      return reply(await comms.saveTemplate(adminId, a.key, a.body));
    case "draft":
      return reply(await comms.createDrafts(adminId, a));
    case "confirm":
      return json(await comms.confirmDrafts(adminId, a.channel));
    case "cancel":
      return json(await comms.cancelPending(adminId, a.channel));
    case "pause":
      return json(await comms.setQueuePaused(adminId, true));
    case "resume":
      return json(await comms.setQueuePaused(adminId, false));
    case "test": {
      if (rateLimited(`comms-test:${adminId}`, 10, 60_000)) return fail(429, "rate_limited");
      if (unknownVars(a.body).length) return fail(409, "unknown_variable");
      const link = `https://t.me/${process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? ""}/seats`;
      const r = await botApi("sendMessage", { chat_id: adminId, text: `Проверка сообщения:\n\n${renderTemplate(a.body, { name: "Имя Фамилия", link })}` });
      return r.ok ? json({ ok: true }) : fail(409, r.error_code === 403 ? "bot_blocked" : "send_failed");
    }
    case "send_bot": {
      // Порция за вызов: функция на Vercel ограничена по времени, админка повторяет запрос до конца очереди
      const started = Date.now();
      let sent = 0;
      let failed = 0;
      while (Date.now() - started < 6000) {
        const r = await comms.processNext("BOT", botSender);
        if (r === "sent") sent++;
        else if (r === "failed") failed++;
        else return json({ ok: true, sent, failed, more: false, waiting: r === "waiting" });
      }
      return json({ ok: true, sent, failed, more: true, waiting: false });
    }
  }
});
