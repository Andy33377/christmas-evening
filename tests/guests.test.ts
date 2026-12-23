import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { parseGuestList, parseLine } from "@/lib/guests/parse";
import { importGuests, listGuests, previewImport, updateGuest } from "@/lib/guests/service";
import { claimByName, confirmLink, confirmMatchingLinks, createInvitation, findOrClaim, issueInvite, redeemInvitation, unlink } from "@/lib/guests/link";
import { ADMIN_ID, resetDb } from "./helpers/db";

beforeEach(() => resetDb());
afterAll(() => prisma.$disconnect());

describe("разбор списка", () => {
  it.each([
    ["1. Иванов  Иван   @Ivan_ivanov", { fullName: "Иванов Иван", username: "ivan_ivanov", phone: null, pending: false, reviewReason: null }],
    ["Петрова Анна anna_petrova ⛔️", { fullName: "Петрова Анна", username: "anna_petrova", phone: null, pending: true, reviewReason: null }],
    ["12) Сидоров Пётр +373 (777) 12-345", { fullName: "Сидоров Пётр", username: null, phone: "37377712345", pending: false, reviewReason: null }],
    ["Орлов Олег; https://t.me/oleg_orlov; ⛔", { fullName: "Орлов Олег", username: "oleg_orlov", phone: null, pending: true, reviewReason: null }],
    ["Мария-Анна Кац, 077712345", { fullName: "Мария-Анна Кац", username: null, phone: "37377712345", pending: false, reviewReason: null }],
    // цифры в username без @ — не телефон; номер без кода страны дополняется
    ["Иванова Инна   Inna123456", { fullName: "Иванова Инна", username: "inna123456", phone: null, pending: false, reviewReason: null }],
    ["Орлов Пётр  77712345", { fullName: "Орлов Пётр", username: null, phone: "37377712345", pending: false, reviewReason: null }],
    ["Smith John @johnsmith", { fullName: "Smith John", username: "johnsmith", phone: null, pending: false, reviewReason: null }],
  ])("%s", (line, expected) => expect(parseLine(line)).toEqual({ gender: null, ...expected }));

  it("пол берём только из явной пометки, инициал — не пометка", () => {
    expect(parseLine("Иванов Иван (м) @ivan_iv")).toMatchObject({ fullName: "Иванов Иван", gender: "MALE", username: "ivan_iv" });
    expect(parseLine("Петрова Анна (Ж) +373 777 12 345 ⛔️")).toMatchObject({ fullName: "Петрова Анна", gender: "FEMALE", pending: true, phone: "37377712345" });
    expect(parseLine("Петрова Анна;anna_p;;ж")).toMatchObject({ fullName: "Петрова Анна", gender: "FEMALE", username: "anna_p" });
    expect(parseLine("Иванов М. @ivan_iv")).toMatchObject({ fullName: "Иванов М.", gender: null });
  });

  it("неполное и неоднозначное — на ручную проверку, без догадок", () => {
    expect(parseLine("Иванов Иван @иван")?.reviewReason).toContain("Некорректный username");
    expect(parseLine("Иванов Иван @ab")?.username).toBeNull();
    expect(parseLine("Иванов Иван 77-12-3")?.reviewReason).toContain("Неполный телефон");
    expect(parseLine("Иванов Иван")?.reviewReason).toBe("Нет контакта");
    expect(parseLine("Иван @ivan_one @ivan_two")).toMatchObject({ username: null, reviewReason: expect.stringContaining("Несколько username") });
    expect(parseLine("   ")).toBeNull();
  });

  it("пропускает заголовок CSV и пустые строки", () => {
    expect(parseGuestList("ФИО;Username;Телефон\r\n\r\nИванов Иван;ivan_iv;\r\n")).toHaveLength(1);
  });
});

describe("импорт", () => {
  const list = "Иванов Иван @ivan_iv\nПетрова Анна @anna_p ⛔️\nИванов  Иван @Ivan_Iv\nИванов Иван @other_ivan";

  it("⛔ сохраняется как pending; дубли пропускаются; тёзка помечается", async () => {
    expect((await previewImport(list)).map((r) => r.duplicate)).toEqual([false, false, true, false]);
    expect(await importGuests(ADMIN_ID, list)).toEqual({ created: 3, confirmed: 0, filled: 0, duplicates: 1 });
    const guests = await listGuests();
    expect(guests.find((g) => g.username === "anna_p")).toMatchObject({ registration: "PENDING", game: "PENDING" });
    expect(guests.find((g) => g.username === "ivan_iv")).toMatchObject({ registration: "CONFIRMED", game: "PARTICIPATING" });
    expect(guests.find((g) => g.username === "other_ivan")?.reviewReason).toContain("Такое имя уже есть");
  });

  it("ожидающий, который в новом списке без ⛔, подтверждается; остальных не трогаем", async () => {
    await importGuests(ADMIN_ID, "Петрова Анна @anna_p ⛔️\nСидоров Пётр @petr_s ⛔️\nОрлов Олег\nКац Мария (ж) @maria_k");
    const maria = (await listGuests()).find((g) => g.username === "maria_k")!;
    await updateGuest(ADMIN_ID, maria.id, { game: "DECLINED" });
    const next = "Петрова Анна @anna_p\nСидоров Пётр @petr_s ⛔️\nОрлов Олег 077712345\nКац Мария (м) @maria_k";
    expect((await previewImport(next)).map((r) => r.change)).toEqual(["confirm", null, "fill", null]);
    expect((await listGuests()).find((g) => g.username === "anna_p")?.game).toBe("PENDING"); // проверка ничего не пишет
    expect(await importGuests(ADMIN_ID, next)).toEqual({ created: 0, confirmed: 1, filled: 1, duplicates: 2 });
    const by = new Map((await listGuests()).map((g) => [g.fullName, g]));
    expect(by.get("Петрова Анна")).toMatchObject({ registration: "CONFIRMED", game: "PARTICIPATING" });
    expect(by.get("Сидоров Пётр")).toMatchObject({ registration: "PENDING", game: "PENDING" });
    expect(by.get("Орлов Олег")).toMatchObject({ phone: "37377712345", reviewReason: null });
    expect(by.get("Кац Мария")).toMatchObject({ gender: "FEMALE", game: "DECLINED" });
  });

  it("строка с контактами двух разных людей никого не подтверждает", async () => {
    await importGuests(ADMIN_ID, "Петрова Анна @anna_p ⛔️\nОрлов Олег 077712345 ⛔️");
    expect((await previewImport("Петрова Анна @anna_p 077712345"))[0]).toMatchObject({ duplicate: true, change: null });
  });

  it("повторный и одновременный импорт не создаёт копий", async () => {
    await Promise.all([importGuests(ADMIN_ID, list), importGuests(ADMIN_ID, list)]);
    expect(await prisma.participant.count()).toBe(3);
  });

  it("журнал не содержит имён и контактов", async () => {
    await importGuests(ADMIN_ID, list);
    expect(JSON.stringify((await prisma.auditLog.findMany()).map((a) => a.details))).not.toMatch(/Иван|ivan/i);
  });
});

describe("привязка Telegram", () => {
  const add = (data: Partial<{ username: string; reviewReason: string }> = {}) =>
    prisma.participant.create({ data: { fullName: "Иванов Иван", username: "ivan_iv", registration: "CONFIRMED", game: "PARTICIPATING", ...data } });

  it("ссылка + совпавший username → привязан; второй человек ссылку использовать не может", async () => {
    const p = await add();
    const token = await createInvitation(p.id);
    expect(await redeemInvitation(token, { id: 1, username: "Ivan_IV" })).toBe("linked");
    expect(await redeemInvitation(token, { id: 1, username: "Ivan_IV" })).toBe("linked");
    expect(await redeemInvitation(token, { id: 2, username: "thief" })).toBe("used");
    expect((await prisma.participant.findUniqueOrThrow({ where: { id: p.id } })).telegramId).toBe(1n);
  });

  it("чужой аккаунт по ссылке → только ручная проверка", async () => {
    const p = await add();
    expect(await redeemInvitation(await createInvitation(p.id), { id: 2, username: "stranger" })).toBe("verification");
    expect((await prisma.participant.findUniqueOrThrow({ where: { id: p.id } })).link).toBe("VERIFICATION_REQUIRED");
    // массовое подтверждение такого не пропускает
    expect(await confirmMatchingLinks(ADMIN_ID)).toMatchObject({ count: 0 });
    expect(await confirmLink(ADMIN_ID, p.id)).toEqual({ ok: true });
  });

  it("просроченная, выдуманная и отозванная ссылки не работают", async () => {
    const p = await add();
    const token = await createInvitation(p.id);
    await prisma.invitation.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await redeemInvitation(token, { id: 1, username: "ivan_iv" })).toBe("expired");
    expect(await redeemInvitation("A".repeat(22), { id: 1 })).toBe("invalid");
    expect(await redeemInvitation("'; DROP TABLE", { id: 1 })).toBe("invalid");
    const second = await createInvitation(p.id);
    await unlink(ADMIN_ID, p.id);
    expect(await redeemInvitation(second, { id: 1, username: "ivan_iv" })).toBe("used");
  });

  it("одновременное открытие одной ссылки двумя людьми: привязан один", async () => {
    const p = await prisma.participant.create({ data: { fullName: "Без Контакта", phone: "37377712345" } });
    const token = await createInvitation(p.id);
    const r = await Promise.all([redeemInvitation(token, { id: 1 }), redeemInvitation(token, { id: 2 })]);
    expect(r.sort()).toEqual(["linked", "used"]);
  });

  it("один аккаунт не привязывается к двум людям", async () => {
    const a = await add();
    const b = await prisma.participant.create({ data: { fullName: "Другой", phone: "37377700000" } });
    await redeemInvitation(await createInvitation(a.id), { id: 1, username: "ivan_iv" });
    expect(await redeemInvitation(await createInvitation(b.id), { id: 1, username: "ivan_iv" })).toBe("already_linked");
  });

  it("username совпал со списком — привязан сразу, без ссылки и подтверждения", async () => {
    const p = await add();
    expect(await findOrClaim({ id: 3, username: "nobody" })).toBeNull();
    expect(await findOrClaim({ id: 1, username: "IVAN_iv" })).toMatchObject({ id: p.id, link: "LINKED" });
    expect(await findOrClaim({ id: 2, username: "ivan_iv" })).toBeNull(); // место занято
  });

  it("заявка, ждавшая подтверждения с тем же username, привязывается сама; пометка «Проверить» не мешает", async () => {
    const p = await add();
    await prisma.participant.update({ where: { id: p.id }, data: { telegramId: 1n, telegramUsername: "ivan_iv", link: "VERIFICATION_REQUIRED" } });
    expect(await findOrClaim({ id: 1, username: "ivan_iv" })).toMatchObject({ link: "LINKED" });
    await add({ username: "petr", reviewReason: "Несколько телефонов" });
    expect(await findOrClaim({ id: 5, username: "petr" })).toMatchObject({ link: "LINKED" });
  });

  it("приняли по имени за другого — username из списка исправляет", async () => {
    const wrong = await add({ username: "tezka" });
    expect(await claimByName({ id: 1, first_name: "Иван", last_name: "Иванов" })).toBe(true);
    const right = await prisma.participant.create({ data: { fullName: "Ваня", username: "vanya" } });
    expect(await findOrClaim({ id: 1, username: "vanya" })).toMatchObject({ id: right.id, link: "LINKED" });
    expect(await prisma.participant.findUniqueOrThrow({ where: { id: wrong.id } })).toMatchObject({ telegramId: null, link: "UNLINKED" });
  });

  it("совпали имя и фамилия — только заявка; владелец username её вытесняет", async () => {
    const p = await add();
    expect(await claimByName({ id: 7, first_name: "Иван" })).toBe(false);
    expect(await claimByName({ id: 7, first_name: "Иван", last_name: "Иванов" })).toBe(true);
    expect(await findOrClaim({ id: 7, username: "other" })).toMatchObject({ id: p.id, link: "VERIFICATION_REQUIRED" });
    expect(await claimByName({ id: 8, first_name: "Иван", last_name: "Иванов" })).toBe(false);
    expect(await findOrClaim({ id: 1, username: "ivan_iv" })).toMatchObject({ id: p.id, link: "LINKED", telegramId: 1n });
    expect(await findOrClaim({ id: 7, username: "other" })).toBeNull();
  });

  it("имя берём и из брони; тёзок не угадываем", async () => {
    const p = await add();
    await prisma.user.create({ data: { telegramId: 7n, firstName: "Иван", lastName: "Иванов" } });
    expect(await claimByName({ id: 7, first_name: "Vanya" })).toBe(true);
    await unlink(ADMIN_ID, p.id);
    await add({ username: "ivan_two" });
    expect(await claimByName({ id: 7, first_name: "Иван", last_name: "Иванов" })).toBe(false);
  });

  it("отказавшемуся от сообщений ссылку не выдаём", async () => {
    const p = await add();
    await updateGuest(ADMIN_ID, p.id, { optedOut: true });
    expect(await issueInvite(ADMIN_ID, p.id)).toEqual({ ok: false, error: "opted_out" });
  });
});
