import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleBotUpdate } from "@/lib/admin-login";
import { getAdminOverview, setBookingState, setOpensAt } from "@/lib/booking/admin";
import { bookSeat, cancelOwnBooking, getPublicSeatMap } from "@/lib/booking/service";
import { prisma } from "@/lib/db";
import { getGroupPost, sendGroupPost } from "@/lib/group-post";
import { eventLocalToIso, openingLabel } from "@/lib/time";
import { ADMIN_ID, resetDb } from "./helpers/db";

const guest = (telegramId: number, seatId: string) => bookSeat({ telegramId, firstName: "Иван", lastName: ["Петров", "Сидоров", "Козлов", "Орлов"][telegramId % 4], seatId });
const minutes = (n: number) => new Date(Date.now() + n * 60_000);

beforeEach(async () => {
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "test");
  await resetDb("WAITING");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
afterAll(() => prisma.$disconnect());

describe("рассадка открывается сама", () => {
  it("до срока занять нельзя, после — можно, без чьих-либо действий", async () => {
    await setOpensAt(ADMIN_ID, minutes(5));
    expect(await guest(1, "T01-S01")).toEqual({ ok: false, error: "not_open" });
    expect(await getPublicSeatMap(1)).toMatchObject({ state: "WAITING", opensAt: expect.any(String) });
    await prisma.eventSettings.update({ where: { id: 1 }, data: { opensAt: minutes(-1) } }); // время пришло
    expect(await getPublicSeatMap(1)).toMatchObject({ state: "OPEN", opensAt: null });
    expect(await getAdminOverview()).toMatchObject({ state: "OPEN", opensAt: null });
    expect(await guest(1, "T01-S01")).toMatchObject({ ok: true });
  });

  it("закрыть или вернуть в ожидание можно и после срока; будущий срок ручное ожидание не сбрасывает", async () => {
    await prisma.eventSettings.update({ where: { id: 1 }, data: { opensAt: minutes(-1) } });
    await setBookingState(ADMIN_ID, "WAITING");
    expect((await getPublicSeatMap(1)).state).toBe("WAITING");
    await setOpensAt(ADMIN_ID, minutes(5));
    await setBookingState(ADMIN_ID, "CLOSED");
    await setBookingState(ADMIN_ID, "WAITING");
    expect((await getAdminOverview()).opensAt).not.toBeNull();
    await prisma.eventSettings.update({ where: { id: 1 }, data: { state: "CLOSED", opensAt: minutes(-1) } });
    expect((await getPublicSeatMap(1)).state).toBe("CLOSED");
  });

  it("время считается по Кишинёву", () => {
    expect(eventLocalToIso("2026-12-25T17:00")).toBe("2026-12-25T15:00:00.000Z");
    expect(eventLocalToIso("2026-07-01T17:00")).toBe("2026-07-01T14:00:00.000Z");
    expect(eventLocalToIso("")).toBeNull();
    expect(openingLabel("2026-12-25T15:00:00Z")).toBe("пятница, 25 декабря, 17:00");
  });
});

describe("одно место на человека", () => {
  it("второе место занять нельзя; отменил — занял другое; чужую бронь не трогает", async () => {
    await setBookingState(ADMIN_ID, "OPEN");
    await guest(1, "T01-S01");
    await guest(2, "T01-S02");
    expect(await guest(1, "T01-S03")).toEqual({ ok: false, error: "already_booked" });
    expect((await Promise.all(["T02-S01", "T02-S02", "T02-S03"].map((s) => guest(3, s)))).filter((r) => r.ok)).toHaveLength(1);
    expect(await cancelOwnBooking(1)).toEqual({ ok: true });
    expect(await cancelOwnBooking(1)).toEqual({ ok: false, error: "not_found" });
    expect(await guest(1, "T01-S03")).toMatchObject({ ok: true });
    expect((await prisma.booking.findMany({ where: { user: { telegramId: { in: [BigInt(1), BigInt(2)] } } }, orderBy: { seatId: "asc" } })).map((b) => b.seatId)).toEqual(["T01-S02", "T01-S03"]);
    await setBookingState(ADMIN_ID, "CLOSED");
    expect(await cancelOwnBooking(1)).toEqual({ ok: false, error: "not_open" });
  });
});

describe("пост в группу", () => {
  const add = (from: number, text = "/start@TestBot post") => ({ message: { chat: { id: -100777, type: "supergroup", title: "Молодёжь" }, from: { id: from }, text } });
  const telegram = (...answers: object[]) => {
    const sent: { chat_id: number; text: string; reply_markup: { inline_keyboard: { url: string }[][] } }[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(init.body as string));
      const answer = answers.shift() ?? { ok: true };
      if (answer instanceof Error) throw answer;
      return Response.json(answer);
    });
    return sent;
  };

  it("группу подключает только администратор с полным доступом", async () => {
    const call = vi.fn(async () => ({ ok: true }));
    await prisma.admin.create({ data: { telegramId: BigInt(ADMIN_ID) } });
    await prisma.admin.create({ data: { telegramId: BigInt(55), role: "VIEWER" } });
    for (const update of [add(1), add(55), add(ADMIN_ID, "/start@OtherBot post"), add(ADMIN_ID, "привет")]) await handleBotUpdate(update, call, "TestBot");
    expect((await prisma.eventSettings.findUnique({ where: { id: 1 } }))?.groupChatId).toBeNull();
    expect(call).not.toHaveBeenCalled();
    await handleBotUpdate(add(ADMIN_ID), call, "TestBot");
    expect((await getGroupPost()).group).toBe("Молодёжь");
    expect(call).toHaveBeenCalledWith("sendMessage", expect.objectContaining({ chat_id: ADMIN_ID })); // ответ — лично, не в группу
  });

  it("назначили бота админом — группа подключилась сама; чужой админ группы и личный чат не считаются", async () => {
    const call = vi.fn(async () => ({ ok: true }));
    await prisma.admin.create({ data: { telegramId: BigInt(ADMIN_ID) } });
    const promoted = (from: number, status = "administrator", type = "supergroup") => ({ my_chat_member: { chat: { id: -100777, type, title: "Молодёжь" }, from: { id: from }, new_chat_member: { status } } });
    for (const update of [promoted(1), promoted(ADMIN_ID, "left"), promoted(ADMIN_ID, "member", "private")]) await handleBotUpdate(update, call, "TestBot");
    expect((await prisma.eventSettings.findUnique({ where: { id: 1 } }))?.groupChatId).toBeNull();
    await handleBotUpdate(promoted(ADMIN_ID, "member"), call, "TestBot");
    await handleBotUpdate(promoted(ADMIN_ID), call, "TestBot");
    expect((await getGroupPost()).group).toBe("Молодёжь");
    expect(call).toHaveBeenCalledTimes(1); // повторное событие о той же группе — без второго сообщения
  });

  it("двойное нажатие отправляет один пост; отказ Telegram не мешает повторить, молчание — мешает", async () => {
    await prisma.eventSettings.update({ where: { id: 1 }, data: { groupChatId: BigInt(-100777) } });
    let sent = telegram();
    const both = await Promise.all([sendGroupPost(ADMIN_ID, "Привет"), sendGroupPost(ADMIN_ID, "Привет")]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(sent.map((m) => m.chat_id)).toEqual([-100777]);
    expect(sent[0].reply_markup.inline_keyboard.map(([b]) => b.url.split("startapp=")[1])).toEqual(["friend"]);

    const later = () => prisma.eventSettings.update({ where: { id: 1 }, data: { groupPostedAt: minutes(-2) } });
    await later();
    telegram({ ok: false, error_code: 403 });
    expect(await sendGroupPost(ADMIN_ID, "Привет")).toEqual({ ok: false, error: "group_denied" });
    sent = telegram({ ok: false, error_code: 400, parameters: { migrate_to_chat_id: -100888 } });
    expect(await sendGroupPost(ADMIN_ID, "Привет")).toEqual({ ok: true });
    expect(sent.map((m) => m.chat_id)).toEqual([-100777, -100888]);

    await later();
    telegram(new Error("timeout"));
    expect(await sendGroupPost(ADMIN_ID, "Привет")).toEqual({ ok: false, error: "group_unknown" });
    expect(await sendGroupPost(ADMIN_ID, "Привет")).toEqual({ ok: false, error: "just_posted" });
  });
});
