import type { BookingState } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { isKnownSeatId, SEATS, TOTAL_SEATS } from "@/lib/hall-layout";

const SEAT_IDS = SEATS.map((s) => s.id);
import { audit, effectiveState, isUniqueViolation, lockSeats, nameKey, readState, upcoming, type SeatError } from "./common";

export type BookInput = { telegramId: number; firstName: string; lastName: string; username?: string; seatId: string };
export type BookError = SeatError | "not_open" | "already_booked" | "name_taken";
export type BookResult = { ok: true; seatId: string } | { ok: false; error: BookError };

/**
 * Бронирование места. Гарантии:
 *  - строка места блокируется (FOR UPDATE) — бронь и резерв одного места не пересекутся;
 *  - уникальные индексы Booking(userId) и Booking(seatId) исключают двойные брони на уровне БД;
 *  - на одно имя и фамилию — одно место, даже с разных аккаунтов;
 *  - повторное нажатие «Подтвердить» на то же место возвращает успех (идемпотентность).
 */
export async function bookSeat(input: BookInput): Promise<BookResult> {
  if (!isKnownSeatId(input.seatId)) return { ok: false, error: "unknown_seat" };
  const telegramId = BigInt(input.telegramId);

  try {
    return await prisma.$transaction(async (tx): Promise<BookResult> => {
      if ((await readState(tx)) !== "OPEN") return { ok: false, error: "not_open" };

      const [seat] = await lockSeats(tx, [input.seatId]);
      if (!seat) return { ok: false, error: "unknown_seat" };

      const user = await tx.user.upsert({
        where: { telegramId },
        create: { telegramId, firstName: input.firstName, lastName: input.lastName },
        update: {},
        include: { booking: true },
      });
      if (user.booking) {
        return user.booking.seatId === input.seatId
          ? { ok: true, seatId: input.seatId }
          : { ok: false, error: "already_booked" };
      }
      if (seat.reserved) return { ok: false, error: "reserved" };
      if (await tx.booking.findUnique({ where: { seatId: input.seatId } })) return { ok: false, error: "taken" };

      // блокировка по имени: два аккаунта с одним именем не пройдут проверку одновременно
      const key = nameKey(input.firstName, input.lastName);
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
      const seated = await tx.booking.findMany({ select: { user: { select: { firstName: true, lastName: true } } } });
      if (seated.some((b) => nameKey(b.user.firstName, b.user.lastName) === key)) return { ok: false, error: "name_taken" };

      // имя обновляем только при фактическом бронировании
      await tx.user.update({ where: { id: user.id }, data: { firstName: input.firstName, lastName: input.lastName, username: input.username ?? null } });
      await tx.booking.create({ data: { userId: user.id, seatId: input.seatId } });
      return { ok: true, seatId: input.seatId };
    });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    // Гонка: параллельный запрос успел раньше. Смотрим, чем всё закончилось.
    const user = await prisma.user.findUnique({ where: { telegramId }, include: { booking: true } });
    if (user?.booking) {
      return user.booking.seatId === input.seatId
        ? { ok: true, seatId: input.seatId }
        : { ok: false, error: "already_booked" };
    }
    return { ok: false, error: "taken" };
  }
}

/** Человек сам отменяет свою бронь, чтобы выбрать другое место. Только пока рассадка открыта. */
export async function cancelOwnBooking(telegramId: number): Promise<{ ok: true } | { ok: false; error: "not_open" | "not_found" }> {
  return prisma.$transaction(async (tx) => {
    if ((await readState(tx)) !== "OPEN") return { ok: false, error: "not_open" } as const;
    const booking = await tx.booking.findFirst({ where: { user: { telegramId: BigInt(telegramId) } } });
    if (!booking) return { ok: false, error: "not_found" } as const;
    const { count } = await tx.booking.deleteMany({ where: { id: booking.id } });
    if (count) await audit(tx, telegramId, "cancel_own_booking", { seatId: booking.seatId });
    return { ok: true } as const;
  });
}

/** Человек сменил ник в Telegram — ссылка «Написать» на его месте ведёт на новый. Пишет в базу, только если ник другой. */
export async function syncUsername(telegramId: number, username?: string) {
  await prisma.user.updateMany({
    where: { telegramId: BigInt(telegramId), booking: { isNot: null }, ...(username ? { OR: [{ username: null }, { username: { not: username } }] } : { username: { not: null } }) },
    data: { username: username ?? null },
  });
}

export type PublicSeatStatus = "free" | "taken" | "reserved" | "mine";

export type PublicSeatMap = {
  state: BookingState;
  /** когда рассадка откроется сама; null — время не назначено или уже прошло */
  opensAt: string | null;
  /** организатор разрешил гостям видеть, кто где сидит, и писать друг другу */
  names: boolean;
  /** name и username (занятые чужие места) — только при names; reservedFor (для кого резерв) видят все гости */
  seats: { id: string; status: PublicSeatStatus; name?: string; username?: string; reservedFor?: string }[];
  counts: { total: number; free: number; taken: number; reserved: number };
  myBooking: null | {
    seatId: string;
    tableNumber: number;
    seatNumber: number;
    firstName: string;
    lastName: string;
    username: string | null;
    createdAt: string;
  };
};

/**
 * Карта мест для участника. Имя и ник на занятом месте отдаются, только если у смотрящего есть доступ к рассадке
 * (withNames) и организатор включил их показ (EventSettings.showNames, по умолчанию выключено). Telegram ID и подписи резервов не отдаются никогда.
 */
export async function getPublicSeatMap(telegramId: number, { withNames = false } = {}): Promise<PublicSeatMap> {
  const [settings, seats, me] = await Promise.all([
    prisma.eventSettings.findUnique({ where: { id: 1 } }),
    prisma.seat.findMany({
      where: { id: { in: SEAT_IDS } },
      select: {
        id: true,
        reserved: true,
        reserveNote: true,
        booking: { select: { user: { select: { telegramId: true, firstName: true, lastName: true, username: true } } } },
      },
      orderBy: { id: "asc" },
    }),
    prisma.user.findUnique({
      where: { telegramId: BigInt(telegramId) },
      select: { firstName: true, lastName: true, username: true, booking: { include: { seat: true } } },
    }),
  ]);

  const state = effectiveState(settings);
  const showNames = withNames && !!settings?.showNames;
  const counts = { total: TOTAL_SEATS, free: 0, taken: 0, reserved: 0 };
  const result = seats.map((s) => {
    let status: PublicSeatStatus = "free";
    if (s.booking) status = s.booking.user.telegramId === BigInt(telegramId) ? "mine" : "taken";
    else if (s.reserved) status = "reserved";
    if (status === "free") counts.free++;
    else if (status === "reserved") counts.reserved++;
    else counts.taken++;
    if (status === "taken" && showNames) {
      const { firstName, lastName, username } = s.booking!.user;
      return { id: s.id, status, name: `${firstName} ${lastName}`, ...(username && { username }) };
    }
    // подпись резерва пишет сам организатор, поэтому её видят все гости и без показа имён
    if (status === "reserved" && withNames && s.reserveNote) return { id: s.id, status, reservedFor: s.reserveNote };
    return { id: s.id, status };
  });

  const b = me?.booking;
  return {
    state,
    opensAt: upcoming(settings),
    names: showNames,
    seats: result,
    counts,
    myBooking: b
      ? {
          seatId: b.seatId,
          tableNumber: b.seat.tableNumber,
          seatNumber: b.seat.seatNumber,
          firstName: me!.firstName,
          lastName: me!.lastName,
          username: me!.username,
          createdAt: b.createdAt.toISOString(),
        }
      : null,
  };
}
