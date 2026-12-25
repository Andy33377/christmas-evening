import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { cancelBroadcast, getBroadcastState, rememberBotUser, sendBroadcast, startBroadcast } from "@/lib/broadcast/service";
import { BROADCAST_TEXT, toHtml } from "@/lib/broadcast/text";
import { optOut } from "@/lib/comms/service";
import { botApi } from "@/lib/telegram/bot-api";
import { ADMIN_ID, resetDb } from "./helpers/db";

vi.mock("@/lib/telegram/bot-api", () => ({ botApi: vi.fn() }));
const api = vi.mocked(botApi);
const ORIGIN = "https://example.com";

beforeEach(async () => {
  await resetDb("WAITING");
  api.mockReset().mockResolvedValue({ ok: true });
  for (const id of [1, 2, 3, 3]) await rememberBotUser(id);
});
afterAll(() => prisma.$disconnect());

describe("рассылка всем, кто открывал бота", () => {
  it("уходит каждому один раз: баннер, текст и кнопка в рассадку", async () => {
    expect(await startBroadcast(ADMIN_ID, "Привет, **друзья** <3")).toEqual({ ok: true, count: 3 });
    expect(api).not.toHaveBeenCalled();
    const [a, b] = await Promise.all([sendBroadcast(ORIGIN), sendBroadcast(ORIGIN)]);
    expect(a.sent + b.sent).toBe(3);
    expect(api.mock.calls.map(([, p]) => p.chat_id).sort()).toEqual([1, 2, 3]);
    expect(api.mock.calls[0]).toEqual([
      "sendPhoto",
      expect.objectContaining({ photo: `${ORIGIN}/broadcast-seats.jpg`, caption: "Привет, <b>друзья</b> &lt;3", parse_mode: "HTML", reply_markup: { inline_keyboard: [[{ text: "Занять место", url: expect.stringMatching(/\/seats\?startapp=seats$/) }]] } }),
    ]);
    expect(await startBroadcast(ADMIN_ID, "Привет, **друзья** <3")).toEqual({ ok: false, error: "nobody_left" });
    expect(await startBroadcast(ADMIN_ID, "Другой текст")).toEqual({ ok: true, count: 3 });
  });

  it("не пишет отказавшимся и тем, чья регистрация отменена; «стоп» посреди рассылки действует сразу", async () => {
    await prisma.participant.create({ data: { fullName: "Аня", telegramId: 1n, link: "LINKED", registration: "CANCELLED" } });
    expect(await startBroadcast(ADMIN_ID, "Текст")).toEqual({ ok: true, count: 2 });
    await optOut({ telegramId: 2n });
    await sendBroadcast(ORIGIN);
    expect(api.mock.calls.map(([, p]) => p.chat_id)).toEqual([3]);
    expect((await getBroadcastState()).audience).toBe(1);
  });

  it("две рассылки разом не начать; Telegram просит подождать — сообщение остаётся в очереди; остаток можно отменить", async () => {
    const starts = await Promise.all([startBroadcast(ADMIN_ID, "Текст"), startBroadcast(ADMIN_ID, "Текст")]);
    expect(starts.filter((r) => r.ok)).toHaveLength(1);
    api.mockResolvedValueOnce({ ok: false, error_code: 403 }).mockResolvedValueOnce({ ok: false, error_code: 429, parameters: { retry_after: 7 } });
    expect(await sendBroadcast(ORIGIN)).toEqual({ ok: true, sent: 0, failed: 1, more: true, wait: 7 });
    expect((await getBroadcastState()).last).toMatchObject({ sent: 0, failed: 1, queued: 2 });
    expect(await cancelBroadcast(ADMIN_ID)).toEqual({ ok: true, count: 2 });
    expect(await sendBroadcast(ORIGIN)).toMatchObject({ sent: 0, more: false });
  });

  it("готовый текст помещается в подпись к картинке", () => {
    expect(BROADCAST_TEXT.length).toBeLessThanOrEqual(1000);
    expect(toHtml(BROADCAST_TEXT)).toContain("<b>Скоро откроем выбор мест!</b>");
  });
});
