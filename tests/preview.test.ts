import { afterEach, describe, expect, it } from "vitest";
import { env } from "@/lib/env";
import { prisma } from "@/lib/db";
import { getMembership, getSeatAccess } from "@/lib/http";

const original = process.env.TELEGRAM_CHANNEL_ID;
afterEach(() => {
  process.env.TELEGRAM_CHANNEL_ID = original;
});

describe("режим предпросмотра (канал ещё не задан)", () => {
  it("пустой ID или 0 — канал не задан", () => {
    for (const v of ["", "0", " ", "abc", "-1"]) {
      process.env.TELEGRAM_CHANNEL_ID = v;
      expect(env.channelId, JSON.stringify(v)).toBeNull();
    }
  });

  it("настоящий ID канала или группы распознаётся", () => {
    for (const v of ["-1001234567890", "-987654321", "@my_channel"]) {
      process.env.TELEGRAM_CHANNEL_ID = v;
      expect(env.channelId).toBe(v);
    }
  });

  it("без канала каждый получает предпросмотр, без обращения к Telegram", async () => {
    process.env.TELEGRAM_CHANNEL_ID = "0";
    expect(await getMembership({ id: 42 })).toBe("preview");
  });

  it("без канала место занять нельзя, пока организатор не разрешит всем", async () => {
    process.env.TELEGRAM_CHANNEL_ID = "0";
    const allow = (openToAll: boolean) => prisma.eventSettings.upsert({ where: { id: 1 }, create: { id: 1, openToAll }, update: { openToAll } });
    await allow(false);
    expect(await getSeatAccess({ id: 42 })).toBe("preview");
    await allow(true);
    expect(await getSeatAccess({ id: 42 })).toBe("guest");
    await allow(false);
  });
});
