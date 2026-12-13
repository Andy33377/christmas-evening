import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { SEATS } from "../src/lib/hall-layout";

/** Места из геометрии зала + администраторы из ADMIN_TELEGRAM_IDS. Можно запускать повторно. */
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const created = await prisma.seat.createMany({
  data: SEATS.map(({ id, tableNumber, seatNumber }) => ({ id, tableNumber, seatNumber })),
  skipDuplicates: true,
});
await prisma.eventSettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });

const admins = (process.env.ADMIN_TELEGRAM_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
for (const id of admins) {
  await prisma.admin.upsert({ where: { telegramId: BigInt(id) }, create: { telegramId: BigInt(id) }, update: {} });
}
console.log(`Seats added: ${created.count} (total ${SEATS.length}); admins: ${admins.length}`);
await prisma.$disconnect();
