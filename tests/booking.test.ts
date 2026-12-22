import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { bookSeat, getPublicSeatMap } from "@/lib/booking/service";
import { reserveSeat, setBookingState } from "@/lib/booking/admin";
import { ADMIN_ID, resetDb } from "./helpers/db";

const person = (telegramId: number, seatId: string) => ({
  telegramId,
  firstName: "Иван",
  lastName: "Петров",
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
  it("shows my seat after reload; names only with withNames, never Telegram IDs or reserve notes", async () => {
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
    expect(JSON.stringify(await getPublicSeatMap(1, { withNames: true }))).not.toContain("Секретов");
    await prisma.eventSettings.update({ where: { id: 1 }, data: { showNames: true } });

    const named = await getPublicSeatMap(1, { withNames: true });
    expect(named.seats.find((s) => s.id === "T01-S02")?.name).toBe("Секрет Секретов");
    expect(named.seats.find((s) => s.id === "T01-S01")?.name).toBeUndefined(); // своё место — в myBooking
    expect(JSON.stringify(named)).not.toMatch(/Тайных|"telegramId"|"2"/);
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
