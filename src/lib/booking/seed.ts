import type { PrismaClient } from "@/generated/prisma/client";
import { SEATS } from "@/lib/hall-layout";

/**
 * Приводит места в БД к схеме зала: добавляет недостающие и удаляет места столов,
 * которых больше нет на схеме (только если на них нет брони). Брони не трогает.
 */
export async function ensureSeats(db: PrismaClient) {
  const ids = SEATS.map((s) => s.id);
  const created = await db.seat.createMany({
    data: SEATS.map(({ id, tableNumber, seatNumber }) => ({ id, tableNumber, seatNumber })),
    skipDuplicates: true,
  });
  const removed = await db.seat.deleteMany({ where: { id: { notIn: ids }, booking: null } });
  const orphaned = await db.seat.count({ where: { id: { notIn: ids } } });
  return { created: created.count, removed: removed.count, orphaned };
}
