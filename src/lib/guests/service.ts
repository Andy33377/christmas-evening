import type { Participant } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { audit, type Tx } from "@/lib/booking/common";
import { normalizeName, normalizeUsername, parseGuestList, type ParsedGuest, normalizePhone } from "./parse";

export type ImportRow = ParsedGuest & { duplicate: boolean };

/** Разбор без записи. Дубль — совпал username, телефон или (если контактов нет) ФИО. */
export async function previewImport(text: string, db: Tx | typeof prisma = prisma): Promise<ImportRow[]> {
  const existing = await db.participant.findMany({ select: { fullName: true, username: true, phone: true } });
  const contacts = new Set<string>();
  const names = new Map<string, boolean>(); // имя → есть ли у него контакт
  const remember = (p: { fullName: string; username: string | null; phone: string | null }) => {
    if (p.username) contacts.add(`u:${p.username}`);
    if (p.phone) contacts.add(`p:${p.phone}`);
    names.set(normalizeName(p.fullName), !!(p.username || p.phone));
  };
  existing.forEach(remember);

  return parseGuestList(text).map((g) => {
    const sameContact = (!!g.username && contacts.has(`u:${g.username}`)) || (!!g.phone && contacts.has(`p:${g.phone}`));
    const name = normalizeName(g.fullName);
    const sameName = names.has(name);
    const duplicate = sameContact || (sameName && (!(g.username || g.phone) || !names.get(name)));
    // Тёзка с другим контактом — возможно, другой человек: добавляем, но просим проверить
    if (sameName && !duplicate) g = { ...g, reviewReason: [g.reviewReason, "Такое имя уже есть с другим контактом"].filter(Boolean).join("; ") };
    if (!duplicate) remember(g);
    return { ...g, duplicate };
  });
}

/** Без ⛔ — регистрация подтверждена и участвует в игре; с ⛔ — ожидает. */
export async function importGuests(adminId: number, text: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261226, 1)`; // двойное нажатие «Импортировать»
    const rows = await previewImport(text, tx);
    const fresh = rows.filter((r) => !r.duplicate);
    await tx.participant.createMany({
      data: fresh.map((r) => ({
        fullName: r.fullName,
        username: r.username,
        phone: r.phone,
        gender: r.gender,
        reviewReason: r.reviewReason,
        registration: r.pending ? ("PENDING" as const) : ("CONFIRMED" as const),
        game: r.pending ? ("PENDING" as const) : ("PARTICIPATING" as const),
      })),
    });
    await audit(tx, adminId, "import_guests", { created: fresh.length, duplicates: rows.length - fresh.length });
    return { created: fresh.length, duplicates: rows.length - fresh.length };
  });
}

export type Guest = {
  id: number;
  fullName: string;
  username: string | null;
  phone: string | null;
  gender: Participant["gender"];
  registration: Participant["registration"];
  game: Participant["game"];
  link: Participant["link"];
  invite: Participant["invite"];
  reviewReason: string | null;
  optedOut: boolean;
  telegramUsername: string | null;
  telegramName: string | null;
  seat: { tableNumber: number; seatNumber: number } | null;
};

export async function listGuests(): Promise<Guest[]> {
  const rows = await prisma.participant.findMany({ orderBy: { fullName: "asc" } });
  const users = await prisma.user.findMany({
    where: { telegramId: { in: rows.flatMap((r) => (r.telegramId ? [r.telegramId] : [])) }, booking: { isNot: null } },
    include: { booking: { include: { seat: true } } },
  });
  const seats = new Map(users.map((u) => [u.telegramId, u.booking!.seat]));
  return rows.map((r) => {
    const s = r.telegramId && r.link === "LINKED" ? seats.get(r.telegramId) : undefined;
    return {
      id: r.id,
      fullName: r.fullName,
      username: r.username,
      phone: r.phone,
      gender: r.gender,
      registration: r.registration,
      game: r.game,
      link: r.link,
      invite: r.invite,
      reviewReason: r.reviewReason,
      optedOut: r.optedOut,
      telegramUsername: r.telegramUsername,
      telegramName: r.telegramName,
      seat: s ? { tableNumber: s.tableNumber, seatNumber: s.seatNumber } : null,
    };
  });
}

export type GuestInput = {
  fullName?: string;
  username?: string | null;
  phone?: string | null;
  gender?: Participant["gender"];
  registration?: Participant["registration"];
  game?: Participant["game"];
  reviewed?: boolean;
  optedOut?: boolean;
};

const clean = (i: GuestInput) => ({
  fullName: i.fullName?.replace(/\s+/g, " ").trim(),
  username: i.username === undefined ? undefined : i.username ? normalizeUsername(i.username) : null,
  phone: i.phone === undefined ? undefined : (i.phone && normalizePhone(i.phone)) || null,
  gender: i.gender,
  registration: i.registration,
  game: i.game,
  optedOut: i.optedOut,
  ...(i.reviewed ? { reviewReason: null } : {}),
});

export async function createGuest(adminId: number, input: GuestInput & { fullName: string }) {
  return prisma.$transaction(async (tx) => {
    const g = await tx.participant.create({ data: { ...clean(input), fullName: input.fullName.trim() } });
    await audit(tx, adminId, "create_guest", { participantId: g.id });
    return { ok: true, id: g.id } as const;
  });
}

const FRIEND_LOCK = 2;
/** Все операции, влияющие на состав игры, идут по очереди. */
export const lockFriend = (tx: Tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(20261226, ${FRIEND_LOCK}::int)`;

export async function updateGuest(adminId: number, id: number, input: GuestInput) {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    const g = await tx.participant.findUnique({ where: { id } });
    if (!g) return { ok: false, error: "not_found" } as const;
    const next = { registration: input.registration ?? g.registration, game: input.game ?? g.game };
    const leavesGame = next.registration !== "CONFIRMED" || next.game !== "PARTICIPATING";
    if (leavesGame) {
      // Пара уже объявлена: просто сменить статус нельзя — кто-то останется без подарка. Есть отдельное действие «Вывести из игры».
      const assigned = await tx.secretFriendAssignment.count({ where: { giverId: id, round: { status: "PUBLISHED" } } });
      if (assigned) return { ok: false, error: "in_published_round" } as const;
    }
    await tx.participant.update({ where: { id }, data: clean(input) });
    await audit(tx, adminId, "update_guest", { participantId: id, fields: Object.keys(input), ...(input.registration || input.game ? next : {}) });
    return { ok: true } as const;
  });
}

export async function deleteGuest(adminId: number, id: number) {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    const used = await tx.secretFriendAssignment.count({ where: { OR: [{ giverId: id }, { receiverId: id }] } });
    if (used) return { ok: false, error: "in_round" } as const;
    const { count } = await tx.participant.deleteMany({ where: { id } });
    if (!count) return { ok: false, error: "not_found" } as const;
    await audit(tx, adminId, "delete_guest", { participantId: id });
    return { ok: true } as const;
  });
}
