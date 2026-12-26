import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { cancelBroadcast, getBroadcastState, postToGroup, rememberBotUser, sendBroadcast, startBroadcast } from "@/lib/broadcast/service";
import { BROADCASTS, toHtml } from "@/lib/broadcast/text";
import { STUDIO } from "@/lib/game/errands";
import { DEEDS } from "@/lib/game/rules";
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
    expect(await startBroadcast(ADMIN_ID, "soon", "Привет, **друзья** <3")).toEqual({ ok: true, count: 3 });
    expect(api).not.toHaveBeenCalled();
    const [a, b] = await Promise.all([sendBroadcast(ORIGIN), sendBroadcast(ORIGIN)]);
    expect(a.sent + b.sent).toBe(3);
    expect(api.mock.calls.map(([, p]) => p.chat_id).sort()).toEqual([1, 2, 3]);
    expect(api.mock.calls[0]).toEqual([
      "sendPhoto",
      expect.objectContaining({ photo: `${ORIGIN}/broadcast-seats.jpg`, caption: "Привет, <b>друзья</b> &lt;3", parse_mode: "HTML", reply_markup: { inline_keyboard: [[{ text: "Занять место", url: expect.stringMatching(/\/seats\?startapp=seats$/) }]] } }),
    ]);
    expect(await startBroadcast(ADMIN_ID, "soon", "Привет, **друзья** <3")).toEqual({ ok: false, error: "nobody_left" });
    expect(await startBroadcast(ADMIN_ID, "soon", "Другой текст")).toEqual({ ok: true, count: 3 });
  });

  it("не пишет отказавшимся и тем, чья регистрация отменена; «стоп» посреди рассылки действует сразу", async () => {
    await prisma.participant.create({ data: { fullName: "Аня", telegramId: 1n, link: "LINKED", registration: "CANCELLED" } });
    expect(await startBroadcast(ADMIN_ID, "soon", "Текст")).toEqual({ ok: true, count: 2 });
    await optOut({ telegramId: 2n });
    await sendBroadcast(ORIGIN);
    expect(api.mock.calls.map(([, p]) => p.chat_id)).toEqual([3]);
    expect((await getBroadcastState()).audience).toBe(1);
  });

  it("две рассылки разом не начать; Telegram просит подождать — сообщение остаётся в очереди; остаток можно отменить", async () => {
    const starts = await Promise.all([startBroadcast(ADMIN_ID, "soon", "Текст"), startBroadcast(ADMIN_ID, "soon", "Текст")]);
    expect(starts.filter((r) => r.ok)).toHaveLength(1);
    const slow = { ok: false, error_code: 429, parameters: { retry_after: 7 } };
    api.mockResolvedValueOnce({ ok: false, error_code: 403 }).mockResolvedValueOnce(slow).mockResolvedValueOnce(slow);
    expect(await sendBroadcast(ORIGIN)).toEqual({ ok: true, sent: 0, failed: 1, more: true, wait: 7 });
    expect((await getBroadcastState()).last).toMatchObject({ sent: 0, failed: 1, queued: 2, errors: ["Не запускал бота или заблокировал его: 1"] });
    expect(await cancelBroadcast(ADMIN_ID)).toEqual({ ok: true, count: 2 });
    expect(await sendBroadcast(ORIGIN)).toMatchObject({ sent: 0, more: false });
  });

  it("«Рассадка открыта»: тот же баннер, текст и кнопка в группе и в боте; двойное нажатие — один пост", async () => {
    await prisma.eventSettings.update({ where: { id: 1 }, data: { groupChatId: -100777n, groupTitle: "Молодёжь", state: "OPEN" } });
    const posts = await Promise.all([postToGroup(ADMIN_ID, "open", "Открыто", ORIGIN), postToGroup(ADMIN_ID, "open", "Открыто", ORIGIN)]);
    expect(posts.filter((r) => r.ok)).toHaveLength(1);
    await startBroadcast(ADMIN_ID, "open", "Открыто");
    await sendBroadcast(ORIGIN);
    expect(api.mock.calls.map(([, p]) => p.chat_id)).toEqual([-100777, 1, 2, 3]);
    for (const [method, p] of api.mock.calls) {
      expect(method).toBe("sendPhoto");
      expect(p).toMatchObject({ photo: `${ORIGIN}/broadcast-open.jpg`, reply_markup: { inline_keyboard: [[{ text: "Занять место" }]] } });
    }
    expect(await getBroadcastState()).toMatchObject({ seatingOpen: true, group: "Молодёжь" });
  });

  it("«Подпишите подарки»: в бот только тем, кому выпал Тайный друг, с кнопкой в «Тайный друг»; имён пар в сообщении нет", async () => {
    const add = (fullName: string, telegramId: bigint | null, more = {}) => prisma.participant.create({ data: { fullName, telegramId, link: telegramId ? "LINKED" : "UNLINKED", registration: "CONFIRMED", game: "PARTICIPATING", ...more } });
    const [a, b, c, d] = [await add("Аня", 11n), await add("Боря", 12n, { optedOut: true }), await add("Вера", null), await add("Глеб", 14n)];
    await add("Не играет", 15n, { game: "DECLINED" });
    const round = await prisma.secretFriendRound.create({ data: { status: "GENERATED" } });
    for (const [giver, receiver] of [[a, b], [b, c], [c, d], [d, a]]) await prisma.secretFriendAssignment.create({ data: { roundId: round.id, giverId: giver.id, receiverId: receiver.id } });
    // пары ещё не объявлены — писать некому
    expect(await startBroadcast(ADMIN_ID, "gifts", BROADCASTS.gifts.text)).toEqual({ ok: false, error: "nobody_left" });
    await prisma.secretFriendRound.update({ where: { id: round.id }, data: { status: "PUBLISHED" } });
    expect(await getBroadcastState()).toMatchObject({ friends: 2, friendsMissing: 1, audience: 3 });
    expect(await startBroadcast(ADMIN_ID, "gifts", BROADCASTS.gifts.text)).toEqual({ ok: true, count: 2 });
    await sendBroadcast(ORIGIN);
    expect(api.mock.calls.map(([, p]) => p.chat_id).sort()).toEqual([11, 14]);
    for (const [, p] of api.mock.calls) {
      expect(p).toMatchObject({ photo: `${ORIGIN}/broadcast-gifts.jpg`, reply_markup: { inline_keyboard: [[{ text: "🎁 Кому я дарю", url: expect.stringMatching(/\?startapp=friend$/) }]] } });
      expect(JSON.stringify(p)).not.toMatch(/Аня|Боря|Вера|Глеб/);
    }
    expect(await startBroadcast(ADMIN_ID, "gifts", BROADCASTS.gifts.text)).toEqual({ ok: false, error: "nobody_left" });
  });

  it("«Новый квест»: обещанные баллы сходятся с игрой, текст помещается под картинку", async () => {
    const { text, image } = BROADCASTS.quest;
    expect(text).toContain(`до ${STUDIO.reduce((s, e) => s + DEEDS[e.id], 0)} за`);
    expect(text.length).toBeLessThanOrEqual(1000);
    expect(await startBroadcast(ADMIN_ID, "quest", text)).toEqual({ ok: true, count: 3 });
    await sendBroadcast(ORIGIN);
    expect(api.mock.calls[0][1]).toMatchObject({ photo: `${ORIGIN}${image}`, reply_markup: { inline_keyboard: [[{ text: "Войти в зал" }]] } });
  });

  it("сто человек получают сообщение за несколько секунд, каждый по разу; баннер скачивается однажды", async () => {
    await prisma.botUser.createMany({ data: Array.from({ length: 97 }, (_, i) => ({ telegramId: BigInt(100 + i) })) });
    api.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 300));
      return { ok: true, result: { photo: [{ file_id: "small" }, { file_id: "big" }] } };
    });
    await startBroadcast(ADMIN_ID, "open", "Сто");
    const at = Date.now();
    const total = await sendBroadcast("https://fast.example", 20_000);
    expect(total).toMatchObject({ sent: 100, failed: 0, more: false });
    expect(Date.now() - at).toBeLessThan(9000); // по одному было бы 30 секунд
    expect(new Set(api.mock.calls.map(([, p]) => p.chat_id)).size).toBe(100);
    expect(api.mock.calls.filter(([, p]) => p.photo !== "big")).toHaveLength(1);
  }, 30_000);

  it("готовые тексты помещаются в подпись к картинке", () => {
    for (const b of Object.values(BROADCASTS)) expect(b.text.length).toBeLessThanOrEqual(1000);
    expect(toHtml(BROADCASTS.open.text)).toContain("<b>Рассадка открыта!</b>");
  });
});
