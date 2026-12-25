import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { bookSeat, cancelOwnBooking, getPublicSeatMap, syncUsername } from "@/lib/booking/service";
import { reserveSeat, setBookingState } from "@/lib/booking/admin";
import { SEATS } from "@/lib/hall-layout";
import { ADMIN_ID, resetDb } from "./helpers/db";

const person = (telegramId: number, seatId: string) => ({
  telegramId,
  firstName: "Иван",
  lastName: `Петров${"абвгдежзиклмнопрстуфхцчшщэюя"[telegramId % 28]}${"абвгдежзиклмнопрстуфхцчшщэюя"[Math.floor(telegramId / 28) % 28]}`, // у каждого своя фамилия
  seatId,
});

beforeEach(() => resetDb("OPEN"));
afterAll(() => prisma.$disconnect());

describe("bookSeat", () => {
  it("books a free seat and stores who and when", async () => {
    const res = await bookSeat(person(1, "T06-S05"));
    expect(res.ok).toBe(true);
    const booking = await prisma.booking.findFirstOrThrow({ include: { user: true, seat: true } });
    expect(booking.user.telegramId).toBe(1n);
    expect(booking.user.firstName).toBe("Иван");
    expect(booking.seat.tableNumber).toBe(6);
    expect(booking.seat.seatNumber).toBe(5);
    expect(booking.createdAt).toBeInstanceOf(Date);
  });

  it("does not let one account book a second seat", async () => {
    await bookSeat(person(1, "T01-S01"));
    expect(await bookSeat(person(1, "T01-S02"))).toEqual({ ok: false, error: "already_booked" });
  });

  it("treats a repeated confirm click as the same booking", async () => {
    const a = await bookSeat(person(1, "T01-S01"));
    const b = await bookSeat(person(1, "T01-S01"));
    expect(a.ok && b.ok).toBe(true);
    expect(await prisma.booking.count()).toBe(1);
  });

  it("rejects a seat taken by someone else", async () => {
    await bookSeat(person(1, "T01-S01"));
    expect(await bookSeat(person(2, "T01-S01"))).toEqual({ ok: false, error: "taken" });
  });

  it("rejects reserved and non-existent seats", async () => {
    await reserveSeat(ADMIN_ID, "T02-S03");
    expect(await bookSeat(person(1, "T02-S03"))).toEqual({ ok: false, error: "reserved" });
    expect(await bookSeat(person(1, "T99-S01"))).toEqual({ ok: false, error: "unknown_seat" });
  });

  it("rejects booking before opening and after closing", async () => {
    await setBookingState(ADMIN_ID, "WAITING");
    expect(await bookSeat(person(1, "T01-S01"))).toEqual({ ok: false, error: "not_open" });
    await setBookingState(ADMIN_ID, "CLOSED");
    expect(await bookSeat(person(1, "T01-S01"))).toEqual({ ok: false, error: "not_open" });
  });

  it("на одно имя и фамилию — одно место, даже с другого аккаунта и в другом написании", async () => {
    expect((await bookSeat({ telegramId: 1, firstName: "Пётр", lastName: "Иванов", seatId: "T01-S01" })).ok).toBe(true);
    for (const [firstName, lastName] of [["Пётр", "Иванов"], ["петр", " ИВАНОВ"], ["Иванов", "Петр"]])
      expect(await bookSeat({ telegramId: 2, firstName, lastName, seatId: "T01-S02" })).toEqual({ ok: false, error: "name_taken" });
    expect((await bookSeat({ telegramId: 2, firstName: "Павел", lastName: "Иванов", seatId: "T01-S02" })).ok).toBe(true);
    await cancelOwnBooking(1);
    expect((await bookSeat({ telegramId: 3, firstName: "Пётр", lastName: "Иванов", seatId: "T01-S03" })).ok).toBe(true);
  });

  it("одно имя с двадцати аккаунтов одновременно — одно место", async () => {
    const r = await Promise.all(Array.from({ length: 20 }, (_, i) => bookSeat({ telegramId: 200 + i, firstName: "Анна", lastName: "Иванова", seatId: SEATS[i].id })));
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(r.filter((x) => !x.ok && x.error === "name_taken")).toHaveLength(19);
  });

  it("lets exactly one of many simultaneous requests win the same seat", async () => {
    const results = await Promise.all(Array.from({ length: 25 }, (_, i) => bookSeat(person(100 + i, "T03-S07"))));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.error === "taken")).toBe(true);
    expect(await prisma.booking.count()).toBe(1);
  });

  it("lets one account win only one seat when firing many requests at once", async () => {
    const seats = ["T04-S01", "T04-S02", "T04-S03", "T04-S04", "T04-S05"];
    const results = await Promise.all(seats.map((s) => bookSeat(person(42, s))));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await prisma.booking.count()).toBe(1);
  });

  it("handles a burst of different people booking different seats", async () => {
    const results = await Promise.all(
      Array.from({ length: 60 }, (_, i) => bookSeat(person(1000 + i, `T${String((i % 12) + 1).padStart(2, "0")}-S${String(Math.floor(i / 12) + 1).padStart(2, "0")}`))),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    expect(await prisma.booking.count()).toBe(60);
  });
});

describe("public seat map", () => {
  it("shows my seat after reload; names only with withNames and showNames, reserve notes with withNames, never Telegram IDs", async () => {
    await bookSeat(person(1, "T01-S01"));
    await bookSeat({ ...person(2, "T01-S02"), firstName: "Секрет", lastName: "Секретов" });
    await reserveSeat(ADMIN_ID, "T01-S03", "Семья Тайных");

    const map = await getPublicSeatMap(1);
    const status = (id: string) => map.seats.find((s) => s.id === id)?.status;
    expect(status("T01-S01")).toBe("mine");
    expect(status("T01-S02")).toBe("taken");
    expect(status("T01-S03")).toBe("reserved");
    expect(status("T01-S04")).toBe("free");
    expect(map.myBooking?.seatId).toBe("T01-S01");
    expect(map.counts).toEqual({ total: 156, free: 153, taken: 2, reserved: 1 });
    expect(JSON.stringify(map)).not.toMatch(/Секрет|Тайных/);

    // организатор не включил показ имён — их не видит даже участник канала
    const guest = await getPublicSeatMap(1, { withNames: true });
    expect(JSON.stringify(guest)).not.toContain("Секретов");
    // подпись резерва видят все гости
    expect(guest.seats.find((s) => s.id === "T01-S03")).toEqual({ id: "T01-S03", status: "reserved", reservedFor: "Семья Тайных" });
    await prisma.eventSettings.update({ where: { id: 1 }, data: { showNames: true } });

    const named = await getPublicSeatMap(1, { withNames: true });
    expect(named.seats.find((s) => s.id === "T01-S02")?.name).toBe("Секрет Секретов");
    expect(named.seats.find((s) => s.id === "T01-S01")?.name).toBeUndefined(); // своё место — в myBooking
    expect(named.seats.find((s) => s.id === "T01-S03")).toEqual({ id: "T01-S03", status: "reserved", reservedFor: "Семья Тайных" });
    expect(JSON.stringify(await getPublicSeatMap(1))).not.toContain("Тайных");
    expect(JSON.stringify(named)).not.toMatch(/"telegramId"|"2"/);
  });
});

describe("кто занял место", () => {
  const seat = async (viewer: number, id = "T01-S02") => (await getPublicSeatMap(viewer, { withNames: true })).seats.find((s) => s.id === id);

  it("имя и ник видны, только если организатор включил показ имён", async () => {
    await bookSeat({ ...person(2, "T01-S02"), username: "Anna_Test" });
    expect(await seat(1)).toEqual({ id: "T01-S02", status: "taken" });
    expect((await getPublicSeatMap(1, { withNames: true })).names).toBe(false);
    await prisma.eventSettings.update({ where: { id: 1 }, data: { showNames: true } });
    expect(await seat(1)).toEqual({ id: "T01-S02", status: "taken", name: `Иван ${person(2, "").lastName}`, username: "Anna_Test" });
    expect((await getPublicSeatMap(1)).seats.find((s) => s.id === "T01-S02")).toEqual({ id: "T01-S02", status: "taken" });
    expect((await getPublicSeatMap(2, { withNames: true })).myBooking?.username).toBe("Anna_Test");
  });

  it("новый ник подхватывается сам, без ника писать некуда, отказ от места убирает имя с карты", async () => {
    await prisma.eventSettings.update({ where: { id: 1 }, data: { showNames: true } });
    await bookSeat(person(2, "T01-S02"));
    expect((await seat(1))?.username).toBeUndefined();
    await syncUsername(2, "first_nick");
    expect((await seat(1))?.username).toBe("first_nick");
    await syncUsername(2, "second_nick");
    expect((await seat(1))?.username).toBe("second_nick");
    await syncUsername(2);
    expect((await seat(1))?.username).toBeUndefined();
    await cancelOwnBooking(2);
    expect(await seat(1)).toEqual({ id: "T01-S02", status: "free" });
  });
});

describe("seat sync with hall layout", () => {
  it("removes seats of deleted tables unless booked, and hides them from the map", async () => {
    const { ensureSeats } = await import("@/lib/booking/seed");
    await prisma.seat.createMany({ data: [{ id: "T20-S01", tableNumber: 20, seatNumber: 1 }, { id: "T20-S02", tableNumber: 20, seatNumber: 2 }] });
    const user = await prisma.user.create({ data: { telegramId: 999n, firstName: "А", lastName: "Б" } });
    await prisma.booking.create({ data: { userId: user.id, seatId: "T20-S02" } });

    expect(await ensureSeats(prisma)).toEqual({ created: 0, removed: 1, orphaned: 1 });
    expect((await getPublicSeatMap(1)).seats.find((s) => s.id === "T20-S02")).toBeUndefined();
  });
});
