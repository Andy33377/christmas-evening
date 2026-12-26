import { prisma } from "@/lib/db";
import { ensureSeats } from "@/lib/booking/seed";
import type { BookingState } from "@/generated/prisma/client";

export async function resetDb(state: BookingState = "OPEN") {
  await prisma.$executeRawUnsafe(
    `TRUNCATE "Booking", "User", "Admin", "AdminInvite", "AuditLog", "EventSettings", "Seat", "Participant", "SecretFriendRound", "Announcement", "MessageTemplate","TithePayment","Purchase","Player","NpcRole","BotUser","Broadcast" RESTART IDENTITY CASCADE`,
  );
  await ensureSeats(prisma);
  await prisma.eventSettings.create({ data: { id: 1, state, noMalePairs: false } });
}

export const ADMIN_ID = 9001;
