import { Prisma } from "@/generated/prisma/client";
import type { BookingState } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

export type Tx = Prisma.TransactionClient;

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

export async function readState(db: Tx | typeof prisma = prisma): Promise<BookingState> {
  const s = await db.eventSettings.findUnique({ where: { id: 1 } });
  return s?.state ?? "WAITING";
}

export function audit(tx: Tx, adminId: number, action: string, details: Prisma.InputJsonObject = {}) {
  return tx.auditLog.create({ data: { adminTelegramId: BigInt(adminId), action, details } });
}
