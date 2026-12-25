import type { Participant } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { audit, type Tx } from "@/lib/booking/common";
import { normalizeName, normalizeUsername, parseGuestList, type ParsedGuest, normalizePhone } from "./parse";

/** confirm — человек был в ожидании, а в новом списке он без ⛔; fill — дополнятся пустые поля; null — менять нечего */
export type ImportRow = ParsedGuest & { duplicate: boolean; change: "confirm" | "fill" | null };

type Known = Pick<Participant, "id" | "fullName" | "username" | "phone" | "gender" | "registration" | "game" | "reviewReason" | "optedOut">;
type Patch = Partial<Pick<Known, "fullName" | "username" | "phone" | "gender" | "registration" | "game" | "reviewReason">>;

/** Что добавит строка списка к уже известному человеку. Заполненное организатором не переписываем. */
function patchFor(old: Known, g: ParsedGuest): Patch {
  const patch: Patch = {};
  if (!old.username && g.username) patch.username = g.username;
  if (!old.phone && g.phone) patch.phone = g.phone;
  if (!old.gender && g.gender) patch.gender = g.gender;
  if (old.fullName.startsWith("@") && !g.fullName.startsWith("@")) patch.fullName = g.fullName;
  if (old.reviewReason === "Нет контакта" && (patch.username || patch.phone)) patch.reviewReason = null;
  if (!g.pending && old.registration === "PENDING" && old.game === "PENDING" && !old.optedOut) Object.assign(patch, { registration: "CONFIRMED", game: "PARTICIPATING" });
  return patch;
}

/** Разбор без записи. Дубль — совпал username, телефон или (если контактов нет) ФИО. */
async function planImport(text: string, db: Tx | typeof prisma): Promise<{ row: ImportRow; id: number | null; patch: Patch }[]> {
  const existing = await db.participant.findMany({
    select: { id: true, fullName: true, username: true, phone: true, gender: true, registration: true, game: true, reviewReason: true, optedOut: true },
  });
  const contacts = new Map<string, Known | null>(); // null — человек из этого же списка
  const names = new Map<string, { contact: boolean; who: (Known | null)[] }>();
  const remember = (p: { fullName: string; username: string | null; phone: string | null }, who: Known | null) => {
    if (p.username) contacts.set(`u:${p.username}`, who);
    if (p.phone) contacts.set(`p:${p.phone}`, who);
    const name = normalizeName(p.fullName);
    names.set(name, { contact: !!(p.username || p.phone), who: [...(names.get(name)?.who ?? []), who] });
  };
  existing.forEach((p) => remember(p, p));
  const used = new Set<number>();

  return parseGuestList(text).map((g) => {
    const byContact = [g.username && `u:${g.username}`, g.phone && `p:${g.phone}`].filter((k): k is string => !!k && contacts.has(k)).map((k) => contacts.get(k)!);
    const same = names.get(normalizeName(g.fullName));
    const duplicate = byContact.length > 0 || (!!same && (!(g.username || g.phone) || !same.contact));
    // Тёзка с другим контактом — возможно, другой человек: добавляем, но просим проверить
    if (same && !duplicate) g = { ...g, reviewReason: [g.reviewReason, "Такое имя уже есть с другим контактом"].filter(Boolean).join("; ") };
    if (!duplicate) {
      remember(g, null);
      return { row: { ...g, duplicate, change: null }, id: null, patch: {} };
    }
    // Меняем человека, только если строка однозначно про него одного
    const who = new Set(byContact.length ? byContact : same!.who);
    const [old] = who;
    const patch = who.size === 1 && old && !used.has(old.id) ? patchFor(old, g) : {};
    if (old) used.add(old.id);
    const change = patch.registration ? "confirm" : Object.keys(patch).length ? "fill" : null;
    return { row: { ...g, duplicate, change }, id: change ? old!.id : null, patch };
  });
}

export const previewImport = async (text: string, db: Tx | typeof prisma = prisma): Promise<ImportRow[]> => (await planImport(text, db)).map((p) => p.row);

/** Без ⛔ — регистрация подтверждена и участвует в игре; с ⛔ — ожидает. Кто ждал и теперь в списке без ⛔ — подтверждается. */
export async function importGuests(adminId: number, text: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261226, 1)`; // двойное нажатие «Импортировать»
    await lockFriend(tx); // подтверждение меняет состав игры
    const plan = await planImport(text, tx);
    const fresh = plan.filter((p) => !p.row.duplicate).map((p) => p.row);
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
    for (const p of plan) if (p.id) await tx.participant.update({ where: { id: p.id }, data: p.patch });
    const result = {
      created: fresh.length,
      confirmed: plan.filter((p) => p.row.change === "confirm").length,
      filled: plan.filter((p) => p.row.change === "fill").length,
      duplicates: plan.filter((p) => p.row.duplicate && !p.row.change).length,
    };
    await audit(tx, adminId, "import_guests", result);
    return result;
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
  /** Тайный друг опубликован и человек в нём дарит: открыл ли своего получателя. null — не дарит */
  friendOpened: boolean | null;
};

export async function listGuests(): Promise<Guest[]> {
  const rows = await prisma.participant.findMany({ orderBy: { fullName: "asc" } });
  const users = await prisma.user.findMany({
    where: { telegramId: { in: rows.flatMap((r) => (r.telegramId ? [r.telegramId] : [])) }, booking: { isNot: null } },
    include: { booking: { include: { seat: true } } },
  });
  const seats = new Map(users.map((u) => [u.telegramId, u.booking!.seat]));
  const gives = await prisma.secretFriendAssignment.findMany({ where: { round: { status: "PUBLISHED" } }, select: { giverId: true, viewedAt: true } });
  const opened = new Map(gives.map((a) => [a.giverId, !!a.viewedAt]));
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
      friendOpened: opened.get(r.id) ?? null,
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
