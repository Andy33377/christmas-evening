import type { PrismaClient } from "@/generated/prisma/client";
import { SEATS } from "@/lib/hall-layout";

/** Создаёт недостающие места из геометрии зала. Существующие (и их брони) не трогает. */
export async function ensureSeats(db: PrismaClient) {
  await db.seat.createMany({
    data: SEATS.map(({ id, tableNumber, seatNumber }) => ({ id, tableNumber, seatNumber })),
    skipDuplicates: true,
  });
}
