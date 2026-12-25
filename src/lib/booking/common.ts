import { Prisma } from "@/generated/prisma/client";
import type { BookingState } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

export type Tx = Prisma.TransactionClient;

/** «Пётр  Иванов» и «иванов петр» — один человек: регистр, ё, пробелы и порядок слов не важны. */
export const nameKey = (firstName: string, lastName: string) =>
  `${firstName} ${lastName}`.normalize("NFC").toLowerCase().replaceAll("ё", "е").split(/[^\p{L}\p{M}]+/u).filter(Boolean).sort().join(" ");

export type SeatError = "unknown_seat" | "reserved" | "taken";
export type Result<E extends string> = { ok: true } | { ok: false; error: E };

export function isUniqueViolation(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
}

/** Блокирует строки мест до конца транзакции. Порядок по id исключает взаимные блокировки. */
export async function lockSeats(tx: Tx, ids: string[]) {
  const sorted = [...new Set(ids)].sort();
  return tx.$queryRaw<{ id: string; reserved: boolean }[]>`
    SELECT "id", "reserved" FROM "Seat" WHERE "id" IN (${Prisma.join(sorted)}) ORDER BY "id" FOR UPDATE`;
}

/** Состояние рассадки с учётом назначенного времени: в opensAt ожидание само становится открытием, без отдельного запуска. */
export function effectiveState(s: { state: BookingState; opensAt: Date | null } | null, now = new Date()): BookingState {
  if (!s) return "WAITING";
  return s.state === "WAITING" && s.opensAt && s.opensAt <= now ? "OPEN" : s.state;
}
/** Время открытия, пока оно впереди */
export const upcoming = (s: { state: BookingState; opensAt: Date | null } | null) => (s?.state === "WAITING" && s.opensAt && s.opensAt > new Date() ? s.opensAt.toISOString() : null);

export async function readState(db: Tx | typeof prisma = prisma): Promise<BookingState> {
  return effectiveState(await db.eventSettings.findUnique({ where: { id: 1 } }));
}

export function audit(tx: Tx, adminId: number, action: string, details: Prisma.InputJsonObject = {}) {
  return tx.auditLog.create({ data: { adminTelegramId: BigInt(adminId), action, details } });
}
