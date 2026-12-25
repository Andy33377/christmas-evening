import type { NextRequest } from "next/server";
import { bookSeat, cancelOwnBooking } from "@/lib/booking/service";
import { fail, getMiniAppUser, getSeatAccess, json, rateLimited } from "@/lib/http";
import { bookingSchema } from "@/lib/validation";

export async function POST(req: NextRequest) {
  const user = getMiniAppUser(req);
  if (!user) return fail(401, "unauthorized");
  if (rateLimited(`book:${user.id}`, 10, 60_000)) return fail(429, "rate_limited");

  const parsed = bookingSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");

  // Повторная проверка членства перед бронированием; если Telegram недоступен — запрещаем.
  const membership = await getSeatAccess(user);
  if (membership === "not_member") return fail(403, "not_member");
  if (membership === "unavailable") return fail(503, "membership_unavailable");
  if (membership === "preview") return fail(403, "preview");

  const result = await bookSeat({ telegramId: user.id, username: user.username, ...parsed.data });
  if (result.ok) return json(result);
  const status = { not_open: 409, already_booked: 409, name_taken: 409, taken: 409, reserved: 409, unknown_seat: 404 }[result.error];
  return fail(status, result.error);
}

/** Отменить можно только свою бронь: чья она, определяется по подписи Telegram, а не по запросу. */
export async function DELETE(req: NextRequest) {
  const user = getMiniAppUser(req);
  if (!user) return fail(401, "unauthorized");
  if (rateLimited(`book:${user.id}`, 10, 60_000)) return fail(429, "rate_limited");
  const result = await cancelOwnBooking(user.id);
  return result.ok ? json(result) : fail(409, result.error);
}
