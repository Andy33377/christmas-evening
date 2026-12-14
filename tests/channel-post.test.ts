import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { getBookingState } from "@/lib/booking/admin";
import { DEFAULT_POST_TEXT, lastChannelPostAt, publishChannelPost } from "@/lib/channel-post";
import { ADMIN_ID, resetDb } from "./helpers/db";

beforeEach(() => resetDb("WAITING"));
afterAll(() => prisma.$disconnect());

const deps = (call: ReturnType<typeof vi.fn>, channelId = "-1001234567890") => ({
  call: call as never,
  channelId,
  botUsername: "ChristmasEveningSeatsBot",
});

describe("пост в канал", () => {
  it("публикует пост с кнопкой, открывающей Mini App, и открывает бронирование", async () => {
    const call = vi.fn(async () => ({ ok: true }));
    expect(await publishChannelPost(ADMIN_ID, { text: DEFAULT_POST_TEXT, openBooking: true }, deps(call))).toEqual({ ok: true });

    expect(call).toHaveBeenCalledWith("sendMessage", expect.objectContaining({
      chat_id: "-1001234567890",
      text: DEFAULT_POST_TEXT,
      reply_markup: { inline_keyboard: [[{ text: "Выбрать место", url: "https://t.me/ChristmasEveningSeatsBot/seats" }]] },
    }));
    expect(await getBookingState()).toBe("OPEN");
    expect(await lastChannelPostAt()).not.toBeNull();
  });

  it("можно опубликовать, не открывая бронирование", async () => {
    const call = vi.fn(async () => ({ ok: true }));
    await publishChannelPost(ADMIN_ID, { text: "Скоро", openBooking: false }, deps(call));
    expect(await getBookingState()).toBe("WAITING");
  });

  it("без ID канала ничего не отправляет", async () => {
    const call = vi.fn(async () => ({ ok: true }));
    expect(await publishChannelPost(ADMIN_ID, { text: "x", openBooking: true }, deps(call, "0"))).toEqual({ ok: false, error: "channel_not_set" });
    expect(call).not.toHaveBeenCalled();
    expect(await getBookingState()).toBe("WAITING");
  });

  it("понятная ошибка, если у бота нет права публиковать", async () => {
    const call = vi.fn(async () => ({ ok: false, error_code: 403, description: "need administrator rights" }));
    expect(await publishChannelPost(ADMIN_ID, { text: "x", openBooking: true }, deps(call))).toEqual({ ok: false, error: "bot_no_rights" });
    expect(await getBookingState()).toBe("WAITING"); // пост не ушёл — бронирование не открыто
    expect(await lastChannelPostAt()).toBeNull();
  });
});
