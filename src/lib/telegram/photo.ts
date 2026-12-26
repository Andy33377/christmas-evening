import { env } from "@/lib/env";

/** Снимок с прогулки не больше этого: телефон присылает около 400 КБ */
export const PHOTO_MAX = 3_000_000;
/** Начало любого файла JPEG */
export const isJpeg = (b: Uint8Array) => b.length > 100 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/** Снимок уходит в личный чат с ботом тому, кто его сделал. Нигде не хранится. no_chat — человек не запускал бота */
export async function sendSnapshot(chatId: number, image: Uint8Array<ArrayBuffer>): Promise<"ok" | "no_chat" | "send_failed"> {
  const form = new FormData();
  form.set("chat_id", String(chatId));
  form.set("caption", "📸 Ваше фото с Рождественского вечера");
  form.set("photo", new Blob([image], { type: "image/jpeg" }), "photo.jpg");
  try {
    const res = await fetch(`${env.telegramApiBase}/bot${env.botToken}/sendPhoto`, { method: "POST", body: form, signal: AbortSignal.timeout(20_000) });
    const answer = (await res.json()) as { ok: boolean; error_code?: number; description?: string };
    if (answer.ok) return "ok";
    return answer.error_code === 403 || /chat not found/i.test(answer.description ?? "") ? "no_chat" : "send_failed";
  } catch {
    return "send_failed";
  }
}
