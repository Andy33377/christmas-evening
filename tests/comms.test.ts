import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { handleBotUpdate } from "@/lib/admin-login";
import { cancelPending, confirmDrafts, createDrafts, heartbeat, optOut, processNext, saveTemplate, setQueuePaused, type Sender } from "@/lib/comms/service";
import { redeemInvitation } from "@/lib/guests/link";
import { classifyError, mockSender, samePhone } from "../scripts/userbot/sender.mjs";
import { decryptSession, encryptSession } from "../scripts/userbot/session.mjs";
import { ADMIN_ID, resetDb } from "./helpers/db";

beforeEach(async () => {
  await resetDb();
  await prisma.participant.createMany({
    data: [
      { id: 1, fullName: "Иванов Иван", username: "ivan_iv", registration: "CONFIRMED", game: "PARTICIPATING" },
      { id: 2, fullName: "Петрова Анна", phone: "37377712345", registration: "PENDING" },
      { id: 3, fullName: "Без Контакта", reviewReason: "Нет контакта" },
      { id: 4, fullName: "Уже Внутри", username: "inside", link: "LINKED", telegramId: 44n, registration: "CONFIRMED" },
      { id: 5, fullName: "Не Писать", username: "nope", optedOut: true },
    ],
  });
});
afterAll(() => prisma.$disconnect());

const BODY = "Привет, {имя}! {дата} {время} {ссылка}";
const draft = (over = {}) => createDrafts(ADMIN_ID, { channel: "USERBOT", template: "invite", body: BODY, participantIds: [1, 2, 3, 4, 5], ...over });
const ready = async () => {
  await draft();
  await confirmDrafts(ADMIN_ID, "USERBOT");
  await setQueuePaused(ADMIN_ID, false);
};
const statuses = async () => (await prisma.outboxMessage.findMany({ orderBy: { participantId: "asc" } })).map((m) => m.status);

describe("очередь", () => {
  it("отбирает получателей и объясняет, кого пропустила", async () => {
    expect(await draft()).toEqual({
      ok: true,
      created: 2,
      skipped: { "нужна ручная проверка контакта": 1, "уже в приложении": 1, "отказались от сообщений": 1 },
    });
  });

  it("без подтверждения и без запуска ничего не уходит", async () => {
    const send = vi.fn<Sender>(async () => ({ ok: true }));
    await draft();
    await setQueuePaused(ADMIN_ID, false);
    expect(await processNext("USERBOT", send)).toBe("idle"); // черновики
    await setQueuePaused(ADMIN_ID, true);
    await confirmDrafts(ADMIN_ID, "USERBOT");
    expect(await processNext("USERBOT", send)).toBe("idle"); // остановлена
    expect(send).not.toHaveBeenCalled();
  });

  it("подставляет переменные, а личная ссылка действительно привязывает", async () => {
    await ready();
    const send = vi.fn<Sender>(async () => ({ ok: true }));
    expect(await processNext("USERBOT", send)).toBe("sent");
    const text = send.mock.calls[0][1];
    expect(text).toMatch(/^Привет, Иванов Иван! 26 декабря 16:30 https:\/\/t\.me\/.*startapp=inv_/);
    expect(await redeemInvitation(text.split("inv_")[1], { id: 11, username: "ivan_iv" })).toBe("linked");
    // сам токен в базе не хранится
    expect(JSON.stringify(await prisma.outboxMessage.findMany())).not.toContain(text.split("inv_")[1]);
  });

  it("не отправляет дважды: повторный черновик, два процесса одновременно", async () => {
    await ready();
    const send = vi.fn<Sender>(async () => ({ ok: true }));
    await Promise.all([processNext("USERBOT", send), processNext("USERBOT", send), processNext("USERBOT", send)]);
    expect(send).toHaveBeenCalledTimes(2);
    expect(await draft({ participantIds: [1] })).toMatchObject({ created: 0, skipped: { "уже отправлено или в очереди": 1 } });
  });

  it("прерванная отправка не повторяется сама", async () => {
    await ready();
    await prisma.$executeRaw`UPDATE "OutboxMessage" SET "status"='SENDING', "updatedAt"=now() - interval '20 minutes'`;
    const send = vi.fn<Sender>(async () => ({ ok: true }));
    expect(await processNext("USERBOT", send)).toBe("idle");
    expect(await statuses()).toEqual(["FAILED", "FAILED"]);
  });

  it("FloodWait: весь канал ждёт, при долгом — очередь останавливается с предупреждением", async () => {
    await ready();
    expect(await processNext("USERBOT", async () => classifyError({ errorMessage: "FLOOD", seconds: 30 }))).toBe("waiting");
    const send = vi.fn<Sender>(async () => ({ ok: true }));
    expect(await processNext("USERBOT", send)).toBe("idle");
    expect((await prisma.eventSettings.findFirstOrThrow()).queuePaused).toBe(false);

    await prisma.outboxMessage.updateMany({ data: { notBefore: new Date(0) } });
    await processNext("USERBOT", async () => classifyError({ errorMessage: "FLOOD", seconds: 3600 }));
    expect(await prisma.eventSettings.findFirstOrThrow()).toMatchObject({ queuePaused: true, userbotError: expect.stringContaining("3600") });
    expect(send).not.toHaveBeenCalled();
  });

  it("неизвестный контакт — на ручную проверку; закрытые сообщения — больше не пишем", async () => {
    await ready();
    await processNext("USERBOT", async () => classifyError({ errorMessage: "USERNAME_NOT_OCCUPIED" }));
    await processNext("USERBOT", async () => classifyError({ errorMessage: "USER_PRIVACY_RESTRICTED" }));
    expect(await prisma.participant.findUnique({ where: { id: 1 } })).toMatchObject({ invite: "FAILED", reviewReason: "Контакт в Telegram не найден" });
    expect(await prisma.participant.findUnique({ where: { id: 2 } })).toMatchObject({ optedOut: true });
  });

  it("отказ между подтверждением и отправкой соблюдается; отмена очереди", async () => {
    await ready();
    expect(await optOut({ username: "ivan_iv" })).toBe(true);
    await cancelPending(ADMIN_ID, "USERBOT");
    const send = vi.fn<Sender>(async () => ({ ok: true }));
    expect(await processNext("USERBOT", send)).toBe("idle");
    expect(await statuses()).toEqual(["CANCELLED", "CANCELLED"]);
    expect((await prisma.participant.findUniqueOrThrow({ where: { id: 2 } })).invite).toBe("NOT_SENT");
  });

  it("тестовый режим проходит очередь, но приглашение отправленным не считает", async () => {
    await ready();
    expect(await processNext("USERBOT", mockSender)).toBe("sent");
    expect((await prisma.participant.findUniqueOrThrow({ where: { id: 1 } })).invite).toBe("QUEUED");
  });

  it("после тестового прогона настоящая рассылка возможна, но только с новым подтверждением", async () => {
    await heartbeat("mock");
    await ready();
    expect(await processNext("USERBOT", mockSender)).toBe("sent");
    await heartbeat("live"); // очередь сама останавливается
    const send = vi.fn<Sender>(async () => ({ ok: true }));
    expect(await processNext("USERBOT", send)).toBe("idle");
    expect(send).not.toHaveBeenCalled();
    expect(await draft({ participantIds: [1] })).toMatchObject({ created: 1 });
    await confirmDrafts(ADMIN_ID, "USERBOT");
    await setQueuePaused(ADMIN_ID, false);
    await heartbeat("live"); // обычный сигнал работающего процесса очередь не трогает
    expect(await processNext("USERBOT", send)).toBe("sent");
    expect(await draft({ participantIds: [1] })).toMatchObject({ created: 0 }); // по-настоящему отправленное не повторяем
  });

  it("опечатка в переменной не пропускается", async () => {
    expect(await saveTemplate(ADMIN_ID, "invite", "Привет, {имья}")).toEqual({ ok: false, error: "unknown_variable" });
    expect(await draft({ body: "{link}" })).toEqual({ ok: false, error: "unknown_variable" });
  });

  it("/stop в боте отключает сообщения", async () => {
    await handleBotUpdate({ message: { chat: { id: 44, type: "private" }, from: { id: 44 }, text: "/stop" } }, async () => ({ ok: true }), "Bot");
    expect((await prisma.participant.findUniqueOrThrow({ where: { id: 4 } })).optedOut).toBe(true);
  });
});

describe("сессия и номера", () => {
  it("сессия шифруется, чужой ключ не подходит", () => {
    const enc = encryptSession("secret-session", "correct horse battery");
    expect(enc).not.toContain("secret");
    expect(decryptSession(enc, "correct horse battery")).toBe("secret-session");
    expect(() => decryptSession(enc, "wrong key wrong key")).toThrow("неверный");
  });
  it("местный и международный формат номера совпадают", () => {
    expect(samePhone("37377712345", "077712345")).toBe(true);
    expect(samePhone("37377712345", "77712345")).toBe(true);
    expect(samePhone("37377712346", "077712345")).toBe(false);
    expect(samePhone(undefined, "077712345")).toBe(false);
  });
});
