import { getCommsState } from "@/lib/comms/service";
import { prisma } from "@/lib/db";
import { getFriendAdminState } from "@/lib/friend/service";
import { titheTotal } from "@/lib/tithe/service";

/** Общие показатели: только числа. Их видит и роль «Только аналитика», поэтому имён и контактов здесь быть не должно. */
export async function getStats() {
  const [people, friend, comms, tithe] = await Promise.all([
    prisma.participant.findMany({ select: { link: true, registration: true, reviewReason: true } }),
    getFriendAdminState(),
    getCommsState(),
    titheTotal(),
  ]);
  const count = (f: (p: (typeof people)[number]) => boolean) => people.filter(f).length;
  const messages = (...statuses: string[]) => comms.counts.filter((c) => statuses.includes(c.status)).reduce((a, c) => a + c.count, 0);
  return {
    guests: {
      total: people.length,
      confirmed: count((p) => p.registration === "CONFIRMED"),
      pending: count((p) => p.registration === "PENDING"),
      linked: count((p) => p.link === "LINKED"),
      verify: count((p) => p.link === "VERIFICATION_REQUIRED"),
      review: count((p) => !!p.reviewReason),
    },
    friend: { status: friend.status, valid: friend.valid, counts: friend.counts },
    messages: { sent: messages("SENT"), waiting: messages("DRAFT", "QUEUED", "SENDING"), failed: messages("FAILED"), stopped: !!comms.userbot.error },
    tithe,
  };
}
export type Stats = Awaited<ReturnType<typeof getStats>>;
