import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { ensureSeats } from "../src/lib/booking/seed";
import { SEATS } from "../src/lib/hall-layout";

/** Места по схеме зала + администраторы из ADMIN_TELEGRAM_IDS. Можно запускать повторно. */
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

const seats = await ensureSeats(prisma);
await prisma.eventSettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });

const admins = (process.env.ADMIN_TELEGRAM_IDS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
for (const id of admins) {
  await prisma.admin.upsert({ where: { telegramId: BigInt(id) }, create: { telegramId: BigInt(id) }, update: {} });
}
// Выдавать доступ и выгружать пары Тайного друга файлом может только SUPERADMIN: SUPERADMIN_TELEGRAM_IDS или, если не задано, первый администратор
const supers = (process.env.SUPERADMIN_TELEGRAM_IDS ?? admins[0] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
for (const id of supers) {
  const telegramId = BigInt(id);
  await prisma.admin.upsert({ where: { telegramId }, create: { telegramId, role: "SUPERADMIN" }, update: { role: "SUPERADMIN" } });
}
console.log(`Seats: ${SEATS.length} in layout, +${seats.created} added, -${seats.removed} removed; admins: ${admins.length}`);
if (seats.orphaned) {
  console.warn(`WARNING: ${seats.orphaned} booked seat(s) are not on the hall layout — move those participants in the admin panel`);
}
await prisma.$disconnect();
