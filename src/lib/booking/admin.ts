import type { BookingState } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { isKnownSeatId, SEATS, TOTAL_SEATS } from "@/lib/hall-layout";
import { audit, effectiveState, isUniqueViolation, lockSeats, readState, type Result, type SeatError, upcoming } from "./common";

export const getBookingState = () => readState();

export async function setBookingState(adminId: number, state: BookingState) {
  await prisma.$transaction(async (tx) => {
    await tx.eventSettings.upsert({ where: { id: 1 }, create: { id: 1, state }, update: { state } });
    // назначенное время уже прошло: иначе возврат в «Ожидание» тут же открыл бы рассадку снова
    await tx.eventSettings.updateMany({ where: { id: 1, opensAt: { lte: new Date() } }, data: { opensAt: null } });
    await audit(tx, adminId, "set_state", { state });
  });
}

export async function setSeatingOption(adminId: number, option: { showNames: boolean } | { openToAll: boolean }) {
  await prisma.$transaction(async (tx) => {
    await tx.eventSettings.upsert({ where: { id: 1 }, create: { id: 1, ...option }, update: option });
    await audit(tx, adminId, "showNames" in option ? "set_show_names" : "set_open_to_all", option);
  });
}

/** Назначить, когда рассадка откроется сама, или отменить (null). */
export async function setOpensAt(adminId: number, opensAt: Date | null) {
  await prisma.$transaction(async (tx) => {
    await tx.eventSettings.upsert({ where: { id: 1 }, create: { id: 1, opensAt }, update: { opensAt } });
    await audit(tx, adminId, "set_opens_at", { opensAt: opensAt?.toISOString() ?? null });
  });
}

export async function cancelBooking(adminId: number, bookingId: number): Promise<Result<"not_found">> {
  return prisma.$transaction(async (tx) => {
    const b = await tx.booking.findUnique({ where: { id: bookingId }, include: { user: true } });
    if (!b) return { ok: false, error: "not_found" } as const;
    await tx.booking.delete({ where: { id: bookingId } });
    await audit(tx, adminId, "cancel_booking", {
      seatId: b.seatId,
      userTelegramId: b.user.telegramId.toString(),
      name: `${b.user.firstName} ${b.user.lastName}`,
    });
    return { ok: true } as const;
  });
}

/** Освободить все занятые места разом. Резервы остаются; кто где сидел — в журнале. */
export async function cancelAllBookings(adminId: number): Promise<{ ok: true; cancelled: number }> {
  return prisma.$transaction(async (tx) => {
    // пока места заблокированы, никто не займёт их и не пересядет
    await lockSeats(tx, SEATS.map((s) => s.id));
    const bookings = await tx.booking.findMany({ include: { user: true }, orderBy: { seatId: "asc" } });
    if (!bookings.length) return { ok: true, cancelled: 0 } as const;
    const { count } = await tx.booking.deleteMany({ where: { id: { in: bookings.map((b) => b.id) } } });
    await audit(tx, adminId, "cancel_all_bookings", {
      bookings: bookings.map((b) => ({ seatId: b.seatId, userTelegramId: b.user.telegramId.toString(), name: `${b.user.firstName} ${b.user.lastName}` })),
    });
    return { ok: true, cancelled: count } as const;
  });
}

export async function moveBooking(
  adminId: number,
  bookingId: number,
  targetSeatId: string,
): Promise<Result<SeatError | "not_found">> {
  if (!isKnownSeatId(targetSeatId)) return { ok: false, error: "unknown_seat" };
  try {
    return await prisma.$transaction(async (tx) => {
      const b = await tx.booking.findUnique({ where: { id: bookingId } });
      if (!b) return { ok: false, error: "not_found" } as const;
      if (b.seatId === targetSeatId) return { ok: true } as const;

      const locked = await lockSeats(tx, [b.seatId, targetSeatId]);
      const target = locked.find((s) => s.id === targetSeatId);
      if (!target) return { ok: false, error: "unknown_seat" } as const;
      if (target.reserved) return { ok: false, error: "reserved" } as const;
      if (await tx.booking.findUnique({ where: { seatId: targetSeatId } })) return { ok: false, error: "taken" } as const;

      await tx.booking.update({ where: { id: bookingId }, data: { seatId: targetSeatId } });
      await audit(tx, adminId, "move_booking", { bookingId, from: b.seatId, to: targetSeatId });
      return { ok: true } as const;
    });
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, error: "taken" };
    throw e;
  }
}

export async function reserveSeat(adminId: number, seatId: string, note?: string): Promise<Result<SeatError>> {
  if (!isKnownSeatId(seatId)) return { ok: false, error: "unknown_seat" };
  return prisma.$transaction(async (tx) => {
    const [seat] = await lockSeats(tx, [seatId]);
    if (!seat) return { ok: false, error: "unknown_seat" } as const;
    if (await tx.booking.findUnique({ where: { seatId } })) return { ok: false, error: "taken" } as const;
    await tx.seat.update({ where: { id: seatId }, data: { reserved: true, reserveNote: note?.trim() || null } });
    await audit(tx, adminId, "reserve_seat", { seatId, note: note ?? null });
    return { ok: true } as const;
  });
}

export async function unreserveSeat(adminId: number, seatId: string): Promise<Result<"unknown_seat">> {
  if (!isKnownSeatId(seatId)) return { ok: false, error: "unknown_seat" };
  return prisma.$transaction(async (tx) => {
    const [seat] = await lockSeats(tx, [seatId]);
    if (!seat) return { ok: false, error: "unknown_seat" } as const;
    await tx.seat.update({ where: { id: seatId }, data: { reserved: false, reserveNote: null } });
    await audit(tx, adminId, "unreserve_seat", { seatId });
    return { ok: true } as const;
  });
}

/** Несколько выбранных мест разом: занятые людьми остаются за людьми, у резерва меняется подпись. Возвращает, сколько мест изменилось. */
export async function setReserved(adminId: number, seatIds: string[], reserved: boolean, note?: string): Promise<Result<"unknown_seat"> & { changed?: number; taken?: number }> {
  const ids = [...new Set(seatIds)];
  if (!ids.length || !ids.every(isKnownSeatId)) return { ok: false, error: "unknown_seat" };
  return prisma.$transaction(async (tx) => {
    await lockSeats(tx, ids);
    const { count } = await tx.seat.updateMany({
      where: { id: { in: ids }, booking: null, ...(!reserved && { reserved: true }) },
      data: { reserved, reserveNote: reserved ? note?.trim() || null : null },
    });
    await audit(tx, adminId, reserved ? "reserve_seats" : "unreserve_seats", { seatIds: ids, note: note ?? null, changed: count });
    return { ok: true, changed: count, taken: ids.length - count } as const;
  });
}

/** Весь стол сразу: резервируются свободные места, занятые остаются за людьми. */
export async function reserveTable(adminId: number, tableNumber: number, note?: string): Promise<Result<"unknown_table"> & { reserved?: number; taken?: number }> {
  const ids = SEATS.filter((s) => s.tableNumber === tableNumber).map((s) => s.id);
  if (!ids.length) return { ok: false, error: "unknown_table" };
  return prisma.$transaction(async (tx) => {
    await lockSeats(tx, ids);
    const taken = new Set((await tx.booking.findMany({ where: { seatId: { in: ids } }, select: { seatId: true } })).map((b) => b.seatId));
    const free = ids.filter((id) => !taken.has(id));
    await tx.seat.updateMany({ where: { id: { in: free } }, data: { reserved: true, reserveNote: note?.trim() || null } });
    await audit(tx, adminId, "reserve_table", { tableNumber, note: note ?? null, reserved: free.length, taken: taken.size });
    return { ok: true, reserved: free.length, taken: taken.size } as const;
  });
}

export async function unreserveTable(adminId: number, tableNumber: number): Promise<Result<"unknown_table">> {
  const ids = SEATS.filter((s) => s.tableNumber === tableNumber).map((s) => s.id);
  if (!ids.length) return { ok: false, error: "unknown_table" };
  return prisma.$transaction(async (tx) => {
    await lockSeats(tx, ids);
    await tx.seat.updateMany({ where: { id: { in: ids } }, data: { reserved: false, reserveNote: null } });
    await audit(tx, adminId, "unreserve_table", { tableNumber });
    return { ok: true } as const;
  });
}

export type Participant = {
  bookingId: number;
  seatId: string;
  tableNumber: number;
  seatNumber: number;
  firstName: string;
  lastName: string;
  telegramId: string;
  createdAt: string;
};

export async function listParticipants(query?: string): Promise<Participant[]> {
  const words = (query ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 3);
  const rows = await prisma.booking.findMany({
    where: words.length
      ? {
          AND: words.map((w) => ({
            OR: [
              { user: { firstName: { contains: w, mode: "insensitive" as const } } },
              { user: { lastName: { contains: w, mode: "insensitive" as const } } },
            ],
          })),
        }
      : undefined,
    include: { user: true, seat: true },
    orderBy: [{ seat: { tableNumber: "asc" } }, { seat: { seatNumber: "asc" } }],
  });
  return rows.map((b) => ({
    bookingId: b.id,
    seatId: b.seatId,
    tableNumber: b.seat.tableNumber,
    seatNumber: b.seat.seatNumber,
    firstName: b.user.firstName,
    lastName: b.user.lastName,
    telegramId: b.user.telegramId.toString(),
    createdAt: b.createdAt.toISOString(),
  }));
}

export type AdminSeat = {
  id: string;
  status: "free" | "taken" | "reserved";
  name?: string;
  bookingId?: number;
  note?: string;
};

export async function getAdminOverview() {
  const [settings, seats] = await Promise.all([
    prisma.eventSettings.findUnique({ where: { id: 1 } }),
    prisma.seat.findMany({
      where: { id: { in: SEATS.map((s) => s.id) } },
      include: { booking: { include: { user: true } } },
      orderBy: { id: "asc" },
    }),
  ]);
  const counts = { total: TOTAL_SEATS, free: 0, taken: 0, reserved: 0 };
  const result: AdminSeat[] = seats.map((s) => {
    if (s.booking) {
      counts.taken++;
      return {
        id: s.id,
        status: "taken",
        bookingId: s.booking.id,
        name: `${s.booking.user.firstName} ${s.booking.user.lastName}`,
      };
    }
    if (s.reserved) {
      counts.reserved++;
      return { id: s.id, status: "reserved", note: s.reserveNote ?? undefined };
    }
    counts.free++;
    return { id: s.id, status: "free" };
  });
  return { state: effectiveState(settings), opensAt: upcoming(settings), showNames: settings?.showNames ?? false, openToAll: settings?.openToAll ?? false, channel: !!env.channelId, counts, seats: result };
}
