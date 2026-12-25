import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { bookSeat } from "@/lib/booking/service";
import {
  cancelBooking,
  getBookingState,
  cancelAllBookings,
  listParticipants,
  moveBooking,
  reserveSeat,
  reserveTable,
  setBookingState,
  setReserved,
  unreserveSeat,
  unreserveTable,
} from "@/lib/booking/admin";
import { buildExport, entranceList } from "@/lib/export";
import { EXPORT_KINDS } from "@/lib/validation";
import ExcelJS from "exceljs";
import { ADMIN_ID, resetDb } from "./helpers/db";

beforeEach(() => resetDb("OPEN"));
afterAll(() => prisma.$disconnect());

async function book(telegramId: number, seatId: string, firstName = "Анна", lastName = "Иванова") {
  const r = await bookSeat({ telegramId, firstName, lastName, seatId });
  if (!r.ok) throw new Error(r.error);
  return prisma.booking.findFirstOrThrow({ where: { seatId } });
}

describe("admin operations", () => {
  it("opens and closes booking, with an audit trail", async () => {
    await setBookingState(ADMIN_ID, "CLOSED");
    expect(await getBookingState()).toBe("CLOSED");
    await setBookingState(ADMIN_ID, "OPEN");
    expect(await getBookingState()).toBe("OPEN");
    expect(await prisma.auditLog.count({ where: { action: "set_state" } })).toBe(2);
  });

  it("cancels a booking and frees the seat for the same person", async () => {
    const b = await book(1, "T01-S01");
    expect(await cancelBooking(ADMIN_ID, b.id)).toEqual({ ok: true });
    expect(await prisma.booking.count()).toBe(0);
    expect((await bookSeat({ telegramId: 1, firstName: "А", lastName: "Б", seatId: "T02-S01" })).ok).toBe(true);
  });

  it("moves a participant to a free seat", async () => {
    const b = await book(1, "T01-S01");
    expect(await moveBooking(ADMIN_ID, b.id, "T05-S09")).toEqual({ ok: true });
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).seatId).toBe("T05-S09");
  });

  it("refuses to move onto an occupied or reserved seat", async () => {
    const a = await book(1, "T01-S01");
    await book(2, "T01-S02", "Мария");
    await reserveSeat(ADMIN_ID, "T01-S03");
    expect(await moveBooking(ADMIN_ID, a.id, "T01-S02")).toEqual({ ok: false, error: "taken" });
    expect(await moveBooking(ADMIN_ID, a.id, "T01-S03")).toEqual({ ok: false, error: "reserved" });
    expect(await moveBooking(ADMIN_ID, a.id, "nope")).toEqual({ ok: false, error: "unknown_seat" });
  });

  it("reserves only free seats and can release them", async () => {
    await book(1, "T01-S01");
    expect(await reserveSeat(ADMIN_ID, "T01-S01")).toEqual({ ok: false, error: "taken" });
    expect(await reserveSeat(ADMIN_ID, "T01-S02", "Семья Петровых")).toEqual({ ok: true });
    expect((await prisma.seat.findUniqueOrThrow({ where: { id: "T01-S02" } })).reserveNote).toBe("Семья Петровых");
    expect(await unreserveSeat(ADMIN_ID, "T01-S02")).toEqual({ ok: true });
    expect((await prisma.seat.findUniqueOrThrow({ where: { id: "T01-S02" } })).reserved).toBe(false);
  });

  it("frees every booked seat at once, keeps reserves and logs who sat where", async () => {
    await book(1, "T02-S05");
    await book(2, "T07-S07", "Иван", "Петров");
    await reserveSeat(ADMIN_ID, "T01-S01", "Гость");
    expect(await cancelAllBookings(ADMIN_ID)).toEqual({ ok: true, cancelled: 2 });
    expect(await prisma.booking.count()).toBe(0);
    expect(await prisma.user.count()).toBe(2);
    expect(await prisma.seat.count({ where: { reserved: true } })).toBe(1);
    const log = await prisma.auditLog.findMany({ where: { action: "cancel_all_bookings" } });
    expect(log).toHaveLength(1);
    expect(log[0].details).toEqual({
      bookings: [
        { seatId: "T02-S05", userTelegramId: "1", name: "Анна Иванова" },
        { seatId: "T07-S07", userTelegramId: "2", name: "Иван Петров" },
      ],
    });
    expect((await bookSeat({ telegramId: 1, firstName: "Анна", lastName: "Иванова", seatId: "T07-S07" })).ok).toBe(true);
    await cancelAllBookings(ADMIN_ID);
    expect(await cancelAllBookings(ADMIN_ID)).toEqual({ ok: true, cancelled: 0 });
  });

  it("reserves a whole table for a team, keeping seats already taken", async () => {
    await book(1, "T02-S05");
    expect(await reserveTable(ADMIN_ID, 2, "Команда")).toEqual({ ok: true, reserved: 11, taken: 1 });
    const seats = await prisma.seat.findMany({ where: { tableNumber: 2 } });
    expect(seats.filter((x) => x.reserved)).toHaveLength(11);
    expect(seats.find((x) => x.id === "T02-S05")!.reserved).toBe(false);
    expect(seats.filter((x) => x.reserved).every((x) => x.reserveNote === "Команда")).toBe(true);
    expect((await bookSeat({ telegramId: 2, firstName: "А", lastName: "Б", seatId: "T02-S01" })).ok).toBe(false);
    expect(await prisma.seat.count({ where: { reserved: true, tableNumber: { not: 2 } } })).toBe(0);
    expect(await unreserveTable(ADMIN_ID, 2)).toEqual({ ok: true });
    expect(await prisma.seat.count({ where: { reserved: true } })).toBe(0);
    expect(await reserveTable(ADMIN_ID, 99)).toEqual({ ok: false, error: "unknown_table" });
  });

  it("несколько мест сразу: занятые гостями не трогает, резерв снимается так же", async () => {
    await book(1, "T03-S02");
    const ids = ["T03-S01", "T03-S02", "T04-S05"];
    expect(await setReserved(ADMIN_ID, ids, true, "Семья")).toEqual({ ok: true, changed: 2, taken: 1 });
    expect(await prisma.seat.count({ where: { reserved: true, reserveNote: "Семья" } })).toBe(2);
    // подпись можно дописать или исправить потом, гостя это не касается
    expect(await setReserved(ADMIN_ID, ids, true, "Петровы")).toEqual({ ok: true, changed: 2, taken: 1 });
    expect(await prisma.seat.count({ where: { reserved: true, reserveNote: "Петровы" } })).toBe(2);
    expect(await setReserved(ADMIN_ID, ids, false)).toEqual({ ok: true, changed: 2, taken: 1 });
    expect(await prisma.seat.count({ where: { reserved: true } })).toBe(0);
    expect(await prisma.booking.count()).toBe(1);
    expect(await setReserved(ADMIN_ID, ["T99-S01"], true)).toEqual({ ok: false, error: "unknown_seat" });
  });

  it("never lets a reserve and a booking land on the same seat at once", async () => {
    await Promise.all([
      reserveSeat(ADMIN_ID, "T07-S07"),
      bookSeat({ telegramId: 5, firstName: "А", lastName: "Б", seatId: "T07-S07" }),
    ]);
    const seat = await prisma.seat.findUniqueOrThrow({ where: { id: "T07-S07" }, include: { booking: true } });
    expect(seat.reserved && seat.booking).toBeFalsy();
  });

  it("searches participants by name, sorted by table and seat", async () => {
    await book(1, "T02-S04", "Александр", "Смирнов");
    await book(2, "T01-S07", "Иван", "Петров");
    await book(3, "T01-S02", "Анна", "Иванова");
    expect((await listParticipants()).map((p) => p.seatId)).toEqual(["T01-S02", "T01-S07", "T02-S04"]);
    expect((await listParticipants("петр")).map((p) => p.lastName)).toEqual(["Петров"]);
  });
});

describe("export", () => {
  it("builds Excel and PDF with the required columns", async () => {
    await book(1, "T02-S04", "Александр", "Смирнов");
    await book(2, "T01-S07", "Иван", "Петров");

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(((await buildExport("seating_xlsx")).data) as unknown as Parameters<typeof wb.xlsx.load>[0]);
    const ws = wb.worksheets[0];
    expect(ws.getRow(1).values).toEqual([undefined, "№", "Имя и фамилия", "Стол", "Место", "Дата и время бронирования"]);
    expect(ws.getRow(2).getCell(2).value).toBe("Иван Петров");
    expect(ws.getRow(2).getCell(3).value).toBe(1);

    for (const kind of EXPORT_KINDS.filter((k) => k.endsWith("_pdf"))) {
      const file = await buildExport(kind);
      expect(file.data.subarray(0, 4).toString()).toBe("%PDF");
      // схема обязана поместиться на один лист
      if (kind === "scheme_pdf") expect(file.data.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
    }
  });

  it("на входе ждём всех один раз: список, брони вне списка, без отменивших", async () => {
    await prisma.participant.createMany({
      data: [
        { fullName: "Яковлев Пётр", registration: "CONFIRMED", link: "LINKED", telegramId: 1n },
        { fullName: "Андреева Ольга", registration: "PENDING" },
        { fullName: "Отменил Участие", registration: "CANCELLED" },
      ],
    });
    await book(1, "T02-S04", "Пётр", "Яковлев");
    await book(2, "T01-S07", "Иван", "Петров");
    expect(await entranceList()).toEqual([
      { name: "Андреева Ольга", table: null, seat: null, note: "не подтверждён" },
      { name: "Петров Иван", table: 1, seat: 7, note: "нет в списке" },
      { name: "Яковлев Пётр", table: 2, seat: 4, note: "" },
    ]);
  });
});
