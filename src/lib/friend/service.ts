import { prisma } from "@/lib/db";
import { audit, type Tx } from "@/lib/booking/common";
import { lockFriend } from "@/lib/guests/service";
import { findOrClaim } from "@/lib/guests/link";
import type { TelegramUser } from "@/lib/telegram/init-data";
import { draw, isValidDraw, shuffle, type Pair } from "./draw";

const PLAYING = { registration: "CONFIRMED", game: "PARTICIPATING" } as const;
const ACTIVE = { status: { in: ["GENERATED", "PUBLISHED"] as ("GENERATED" | "PUBLISHED")[] } };

/** Закончить пробу. Раньше она хранилась как черновик жеребьёвки, такие черновики тоже убираем */
async function clearTrial(tx: Tx) {
  const { count } = await tx.admin.updateMany({ where: { trialRecipient: { not: null } }, data: { trialRecipient: null, trialOpenedAt: null } });
  await tx.secretFriendRound.deleteMany({ where: { status: "DRAFT" } });
  return count;
}

export type TrialPerson = { id: string; name: string; /** уже входил, значит, может проверять */ entered: boolean };

/** Кто может участвовать в пробе: только администраторы. Приглашённых, но ещё не входивших, можно лишь показать */
async function trialPeople(tx: Tx | typeof prisma): Promise<TrialPerson[]> {
  const [admins, invites] = await Promise.all([tx.admin.findMany({ orderBy: { createdAt: "asc" } }), tx.adminInvite.findMany({ orderBy: { createdAt: "asc" } })]);
  const ids = { telegramId: { in: admins.map((a) => a.telegramId) } };
  const [guests, users] = await Promise.all([tx.participant.findMany({ where: { ...ids, link: "LINKED" } }), tx.user.findMany({ where: ids })]);
  return [
    ...admins.map((a) => {
      const user = users.find((u) => u.telegramId === a.telegramId);
      const name = guests.find((g) => g.telegramId === a.telegramId)?.fullName ?? (user ? `${user.firstName} ${user.lastName}`.trim() : null);
      return { id: a.telegramId.toString(), name: name ?? (a.username ? `@${a.username}` : `Администратор ${a.telegramId}`), entered: true };
    }),
    ...invites.map((i) => ({ id: `@${i.username}`, name: `@${i.username}`, entered: false })),
  ];
}

const playerIds = async (tx: Tx) => (await tx.participant.findMany({ where: PLAYING, select: { id: true }, orderBy: { id: "asc" } })).map((p) => p.id);
const activeRound = (tx: Tx) => tx.secretFriendRound.findFirst({ where: ACTIVE, include: { assignments: true } });

/** Всё, что запрещено: ручные запреты и, если включено правило, пары «парень дарит парню». */
async function rules(tx: Tx) {
  const [exclusions, settings, males] = await Promise.all([
    tx.secretFriendExclusion.findMany(),
    tx.eventSettings.findUnique({ where: { id: 1 }, select: { noMalePairs: true } }),
    tx.participant.findMany({ where: { gender: "MALE" }, select: { id: true } }),
  ]);
  const noMalePairs = settings?.noMalePairs ?? true;
  return { noMalePairs, forbidden: forbiddenPairs(exclusions, noMalePairs ? males.map((m) => m.id) : []) };
}
const forbiddenPairs = (exclusions: Pair[], males: number[]): Pair[] => [
  ...exclusions,
  ...males.flatMap((giverId) => males.filter((r) => r !== giverId).map((receiverId) => ({ giverId, receiverId }))),
];
const genderMissing = (tx: Tx) => tx.participant.count({ where: { ...PLAYING, gender: null } });

type Fail<E extends string> = { ok: false; error: E };

/** Предварительная жеребьёвка. Повторный запуск до публикации заменяет предыдущий черновик. */
export async function generateRound(adminId: number): Promise<{ ok: true; count: number } | Fail<"published" | "too_few" | "impossible" | "gender_missing" | "too_many_males">> {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    const current = await activeRound(tx);
    if (current?.status === "PUBLISHED") return { ok: false, error: "published" } as const;
    const ids = await playerIds(tx);
    const { noMalePairs, forbidden } = await rules(tx);
    if (ids.length < 2) return { ok: false, error: "too_few" } as const;
    if (noMalePairs) {
      if (await genderMissing(tx)) return { ok: false, error: "gender_missing" } as const;
      if ((await tx.participant.count({ where: { ...PLAYING, gender: "MALE" } })) * 2 > ids.length) return { ok: false, error: "too_many_males" } as const;
    }
    const pairs = draw(ids, forbidden);
    if (!pairs) return { ok: false, error: "impossible" } as const;
    if (!isValidDraw(ids, pairs, forbidden)) throw new Error("draw invariant violated");
    if (current) await tx.secretFriendRound.delete({ where: { id: current.id } });
    const round = await tx.secretFriendRound.create({ data: { status: "GENERATED", assignments: { createMany: { data: pairs } } } });
    await audit(tx, adminId, "friend_generate", { roundId: round.id, count: pairs.length });
    return { ok: true, count: pairs.length } as const;
  });
}

export async function publishRound(adminId: number): Promise<{ ok: true } | Fail<"nothing_to_publish" | "published" | "stale" | "gender_missing">> {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    const round = await activeRound(tx);
    if (!round) return { ok: false, error: "nothing_to_publish" } as const;
    if (round.status === "PUBLISHED") return { ok: false, error: "published" } as const;
    // Состав или запреты изменились после жеребьёвки — нужно провести её заново
    const { noMalePairs, forbidden } = await rules(tx);
    if (noMalePairs && (await genderMissing(tx))) return { ok: false, error: "gender_missing" } as const;
    if (!isValidDraw(await playerIds(tx), round.assignments, forbidden)) return { ok: false, error: "stale" } as const;
    await clearTrial(tx); // проба не должна закрыть настоящий результат
    await tx.secretFriendRound.update({ where: { id: round.id }, data: { status: "PUBLISHED", publishedAt: new Date() } });
    await audit(tx, adminId, "friend_publish", { roundId: round.id });
    return { ok: true } as const;
  });
}

/** Проверить открытие подарка на одном администраторе до публикации. Новая проба заменяет прежнюю. */
export async function startTrial(adminId: number, giver: string, receiver: string): Promise<{ ok: true } | Fail<"published" | "same" | "not_found">> {
  if (giver === receiver) return { ok: false, error: "same" };
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    if ((await activeRound(tx))?.status === "PUBLISHED") return { ok: false, error: "published" } as const;
    const people = await trialPeople(tx);
    const shown = people.find((p) => p.id === receiver);
    if (!shown || !people.some((p) => p.id === giver && p.entered)) return { ok: false, error: "not_found" } as const;
    await clearTrial(tx);
    await tx.admin.update({ where: { telegramId: BigInt(giver) }, data: { trialRecipient: shown.name } });
    await audit(tx, adminId, "friend_trial", { giver, receiver });
    return { ok: true } as const;
  });
}

export async function endTrial(adminId: number): Promise<{ ok: true }> {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    if (await clearTrial(tx)) await audit(tx, adminId, "friend_trial_end", {});
    return { ok: true } as const;
  });
}

/** Закрыть игру: результат уходит в архив, новую жеребьёвку можно провести с нуля. */
export async function archiveRound(adminId: number): Promise<{ ok: true } | Fail<"no_round">> {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    const round = await activeRound(tx);
    if (!round) return { ok: false, error: "no_round" } as const;
    await tx.secretFriendRound.update({ where: { id: round.id }, data: { status: "ARCHIVED" } });
    await audit(tx, adminId, "friend_archive", { roundId: round.id, was: round.status });
    return { ok: true } as const;
  });
}

/**
 * Человек выбыл после публикации: тот, кто дарил ему, теперь дарит тому, кому дарил он.
 * Обычно меняется одно назначение. Если такая замена запрещена, обмениваемся получателем ещё с одним человеком —
 * по возможности с тем, кто свой подарок ещё не открывал.
 */
export async function withdrawPlayer(adminId: number, participantId: number): Promise<{ ok: true } | Fail<"no_round" | "not_playing" | "impossible">> {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    const round = await activeRound(tx);
    if (round?.status !== "PUBLISHED") return { ok: false, error: "no_round" } as const;
    const out = round.assignments.find((a) => a.giverId === participantId);
    const incoming = round.assignments.find((a) => a.receiverId === participantId);
    if (!out || !incoming) return { ok: false, error: "not_playing" } as const;
    const banned = new Set((await rules(tx)).forbidden.map((p) => `${p.giverId}>${p.receiverId}`));
    const allowed = (g: number, r: number) => g !== r && !banned.has(`${g}>${r}`);
    const [a, b] = [incoming.giverId, out.receiverId];
    const direct = allowed(a, b);
    const swaps = direct ? [] : shuffle(round.assignments).filter((s) => s !== out && s !== incoming && allowed(a, s.receiverId) && allowed(s.giverId, b));
    const swap = swaps.find((s) => !s.viewedAt) ?? swaps[0];
    if (!direct && !swap) return { ok: false, error: "impossible" } as const;
    await tx.secretFriendAssignment.delete({ where: { id: out.id } });
    if (swap) {
      // порядок важен: в каждый момент у получателя может быть только один даритель
      await tx.secretFriendAssignment.update({ where: { id: swap.id }, data: { receiverId: b, viewedAt: null } });
      await tx.secretFriendAssignment.update({ where: { id: incoming.id }, data: { receiverId: swap.receiverId, viewedAt: null } });
    } else await tx.secretFriendAssignment.update({ where: { id: incoming.id }, data: { receiverId: b, viewedAt: null } });
    await tx.participant.update({ where: { id: participantId }, data: { game: "DECLINED" } });
    await audit(tx, adminId, "friend_withdraw", { roundId: round.id, participantId });
    return { ok: true } as const;
  });
}

/**
 * Человек подтвердился после публикации: встраиваем его в случайную пару A → B, получается A → он → B.
 * Берём пару, где A ещё не открывал результат. Если открыли все — нужен явный force.
 */
export async function addLatePlayer(
  adminId: number,
  participantId: number,
  force = false,
): Promise<{ ok: true } | Fail<"no_round" | "not_found" | "already_playing" | "all_viewed" | "impossible" | "gender_missing">> {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    const round = await activeRound(tx);
    if (round?.status !== "PUBLISHED") return { ok: false, error: "no_round" } as const;
    if (round.assignments.some((a) => a.giverId === participantId)) return { ok: false, error: "already_playing" } as const;
    const person = await tx.participant.findUnique({ where: { id: participantId } });
    if (!person) return { ok: false, error: "not_found" } as const;
    const { noMalePairs, forbidden } = await rules(tx);
    if (noMalePairs && !person.gender) return { ok: false, error: "gender_missing" } as const;
    const banned = new Set(forbidden.map((e) => `${e.giverId}>${e.receiverId}`));
    const fits = shuffle(round.assignments).filter((a) => !banned.has(`${a.giverId}>${participantId}`) && !banned.has(`${participantId}>${a.receiverId}`));
    if (!fits.length) return { ok: false, error: "impossible" } as const;
    const target = fits.find((a) => !a.viewedAt) ?? (force ? fits[0] : null);
    if (!target) return { ok: false, error: "all_viewed" } as const;
    await tx.secretFriendAssignment.update({ where: { id: target.id }, data: { receiverId: participantId, viewedAt: null } });
    await tx.secretFriendAssignment.create({ data: { roundId: round.id, giverId: participantId, receiverId: target.receiverId } });
    await tx.participant.update({ where: { id: participantId }, data: PLAYING });
    await audit(tx, adminId, "friend_add_late", { roundId: round.id, participantId, forced: !!target.viewedAt });
    return { ok: true } as const;
  });
}

export async function setExclusion(adminId: number, a: number, b: number, mutual: boolean): Promise<{ ok: true } | Fail<"not_found" | "same">> {
  if (a === b) return { ok: false, error: "same" };
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    if ((await tx.participant.count({ where: { id: { in: [a, b] } } })) !== 2) return { ok: false, error: "not_found" } as const;
    const data = [{ giverId: a, receiverId: b }, ...(mutual ? [{ giverId: b, receiverId: a }] : [])];
    await tx.secretFriendExclusion.createMany({ data, skipDuplicates: true });
    await audit(tx, adminId, "friend_exclude", { a, b, mutual });
    return { ok: true } as const;
  });
}

export async function removeExclusion(adminId: number, id: number): Promise<{ ok: true }> {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    await tx.secretFriendExclusion.deleteMany({ where: { id } });
    await audit(tx, adminId, "friend_unexclude", { id });
    return { ok: true } as const;
  });
}

export async function setNoMalePairs(adminId: number, on: boolean): Promise<{ ok: true }> {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    await tx.eventSettings.upsert({ where: { id: 1 }, create: { id: 1, noMalePairs: on }, update: { noMalePairs: on } });
    await audit(tx, adminId, "friend_rule", { noMalePairs: on });
    return { ok: true } as const;
  });
}

/** Отметить сразу нескольких. Список присылает экран организатора: кого он не видел и кто уже отмечен, не трогаем. */
export async function tagUnmarked(adminId: number, ids: number[], gender: "MALE" | "FEMALE") {
  return prisma.$transaction(async (tx) => {
    await lockFriend(tx);
    const { count } = await tx.participant.updateMany({ where: { id: { in: ids }, gender: null }, data: { gender } });
    await audit(tx, adminId, "friend_tag", { count });
    return { ok: true, count } as const;
  });
}

export type FriendAdminState = {
  /** правило «парень не дарит парню» */
  noMalePairs: boolean;
  status: "DRAFT" | "GENERATED" | "PUBLISHED";
  counts: { playing: number; pending: number; declined: number; unlinked: number; assigned: number; viewed: number };
  /** результат жеребьёвки соответствует текущему составу и запретам */
  valid: boolean;
  publishedAt: string | null;
  players: { id: number; fullName: string; playing: boolean; assigned: boolean; gender: "MALE" | "FEMALE" | null }[];
  /** После публикации: кто ещё не открыл своего получателя (кому он дарит, не раскрывается) */
  notOpened: { id: number; fullName: string; contact: string | null; linked: boolean }[];
  exclusions: { id: number; giver: string; receiver: string }[];
  /** администраторы для пробы и сама проба: кто проверяет, кого ему показали, открыл ли он подарок */
  admins: TrialPerson[];
  trial: { giver: string; receiver: string; viewed: boolean } | null;
  history: { action: string; at: string; adminId: string }[];
};

/** Состояние игры для админки. Имён пар здесь нет намеренно. */
export async function getFriendAdminState(): Promise<FriendAdminState> {
  const [round, people, exclusions, log, settings, tester, admins] = await Promise.all([
    prisma.secretFriendRound.findFirst({ where: ACTIVE, include: { assignments: true } }),
    prisma.participant.findMany({ orderBy: { fullName: "asc" } }),
    prisma.secretFriendExclusion.findMany({ include: { giver: true, receiver: true }, orderBy: { id: "asc" } }),
    prisma.auditLog.findMany({ where: { action: { startsWith: "friend_" } }, orderBy: { id: "desc" }, take: 20 }),
    prisma.eventSettings.findUnique({ where: { id: 1 }, select: { noMalePairs: true } }),
    prisma.admin.findFirst({ where: { trialRecipient: { not: null } } }),
    trialPeople(prisma),
  ]);
  const noMalePairs = settings?.noMalePairs ?? true;
  const males = noMalePairs ? people.filter((p) => p.gender === "MALE").map((p) => p.id) : [];
  const playing = people.filter((p) => p.registration === "CONFIRMED" && p.game === "PARTICIPATING");
  const assigned = new Set(round?.assignments.map((a) => a.giverId));
  return {
    noMalePairs,
    status: (round?.status as "GENERATED" | "PUBLISHED" | undefined) ?? "DRAFT",
    counts: {
      playing: playing.length,
      pending: people.filter((p) => p.game !== "DECLINED" && p.registration !== "CANCELLED" && !playing.includes(p)).length,
      declined: people.filter((p) => p.game === "DECLINED" || p.registration === "CANCELLED").length,
      unlinked: playing.filter((p) => p.link !== "LINKED").length,
      assigned: assigned.size,
      viewed: round?.assignments.filter((a) => a.viewedAt).length ?? 0,
    },
    valid: !!round && isValidDraw(playing.map((p) => p.id), round.assignments, forbiddenPairs(exclusions, males)) && !(noMalePairs && playing.some((p) => !p.gender)),
    publishedAt: round?.publishedAt?.toISOString() ?? null,
    players: people.map((p) => ({ id: p.id, fullName: p.fullName, playing: playing.includes(p), assigned: assigned.has(p.id), gender: p.gender })),
    notOpened:
      round?.status === "PUBLISHED"
        ? people
            .filter((p) => round.assignments.some((a) => a.giverId === p.id && !a.viewedAt))
            .map((p) => ({ id: p.id, fullName: p.fullName, contact: p.username ? `@${p.username}` : p.phone ? `+${p.phone}` : null, linked: p.link === "LINKED" }))
        : [],
    exclusions: exclusions.map((e) => ({ id: e.id, giver: e.giver.fullName, receiver: e.receiver.fullName })),
    admins,
    trial: tester && { giver: admins.find((a) => a.id === tester.telegramId.toString())?.name ?? "", receiver: tester.trialRecipient!, viewed: !!tester.trialOpenedAt },
    history: log.map((l) => ({ action: l.action, at: l.createdAt.toISOString(), adminId: l.adminTelegramId.toString() })),
  };
}

/** Раскрытие пар — администраторам с полным доступом, каждый просмотр пишется в журнал. opened — даритель уже открыл, кому дарит. */
export async function revealPairs(adminId: number): Promise<{ giver: string; receiver: string; opened: boolean }[]> {
  return prisma.$transaction(async (tx) => {
    const round = await tx.secretFriendRound.findFirst({ where: ACTIVE, include: { assignments: { include: { giver: true, receiver: true } } } });
    await audit(tx, adminId, "friend_reveal", { roundId: round?.id ?? null });
    return (round?.assignments ?? []).map((a) => ({ giver: a.giver.fullName, receiver: a.receiver.fullName, opened: !!a.viewedAt })).sort((x, y) => x.giver.localeCompare(y.giver, "ru"));
  });
}

// ---------- для участника ----------

export type MyFriend =
  | { status: "unknown" } // аккаунта нет в списке организатора
  | { status: "verification" | "registration_pending" | "not_playing" | "waiting" }
  | { status: "ready"; trial?: true }
  | { status: "opened"; recipient: string; /** чтобы открыть профиль получателя; null — username неизвестен */ username?: string | null; trial?: true };

/** Только собственный результат. Имя и username получателя отдаются лишь после открытия подарка. */
export async function getMyFriend(user: TelegramUser): Promise<MyFriend> {
  const [me, tester] = await Promise.all([findOrClaim(user), prisma.admin.findUnique({ where: { telegramId: BigInt(user.id) } })]);
  if (tester?.trialRecipient) return tester.trialOpenedAt ? { status: "opened", recipient: tester.trialRecipient, trial: true } : { status: "ready", trial: true };
  if (!me) return { status: "unknown" };
  if (me.link !== "LINKED") return { status: "verification" };
  const mine = await prisma.secretFriendAssignment.findFirst({
    where: { giverId: me.id, round: { status: "PUBLISHED" } },
    include: { receiver: { select: { fullName: true, username: true, link: true, telegramUsername: true, telegramName: true } } },
  });
  if (mine) {
    if (!mine.viewedAt) return { status: "ready" };
    const r = mine.receiver;
    // после привязки верим самому Telegram, до неё — списку организатора
    const linked = r.link === "LINKED";
    const recipient = linked && r.telegramName && r.fullName.startsWith("@") ? r.telegramName : r.fullName;
    return { status: "opened", recipient, username: linked ? r.telegramUsername : r.username };
  }
  if (me.game === "DECLINED" || me.registration === "CANCELLED") return { status: "not_playing" };
  if (me.registration === "PENDING" || me.game === "PENDING") return { status: "registration_pending" };
  return { status: "waiting" };
}

export async function openMyFriend(user: TelegramUser): Promise<MyFriend> {
  const trial = await prisma.admin.updateMany({ where: { telegramId: BigInt(user.id), trialRecipient: { not: null } }, data: { trialOpenedAt: new Date() } });
  if (trial.count) return getMyFriend(user);
  const me = await prisma.participant.findUnique({ where: { telegramId: BigInt(user.id) } });
  if (me?.link === "LINKED") {
    await prisma.secretFriendAssignment.updateMany({
      where: { giverId: me.id, viewedAt: null, round: { status: "PUBLISHED" } },
      data: { viewedAt: new Date() },
    });
  }
  return getMyFriend(user);
}
