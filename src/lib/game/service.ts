import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { audit } from "@/lib/booking/common";
import { EVENT_TIMEZONE } from "@/lib/time";
import { HEROES, heroesFor, type Hero } from "@/lib/heroes";
import { censor } from "../../../server/online/censor.mjs";
import type { Npc } from "./npc";
import { npcOf } from "./npc-service";
import { QUESTIONS, type Question } from "./questions";
import { BADGES, BEFORE_FINAL, cleanNick, DAILY_QUIZ, DAILY_XP, dailiesFor, DEEDS, isDaily, isDeed, levelOf, nickFits, nickKey, pointsOf, PRICES, QUIZ_XP, shuffled, titleOf, visitXp } from "./rules";

/**
 * Игра в зале. Телефон сообщает, что человек сделал, а опыт начисляет сервер: по одному разу за ключ. Ответы викторины
 * телефон не знает. Ключи наград: deed:<дело>, day:<дата>:<задание дня>, visit:<дата>, quiz:<вопрос>,
 * try:<вопрос>:<дата> (попытка, 0 опыта: после ошибки вопрос вернётся завтра), admin:<время>.
 */

const dayOf = new Intl.DateTimeFormat("en-CA", { timeZone: EVENT_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" });
/** Дата вечера «2026-12-25»: день меняется в полночь по Кишинёву */
export const today = (now = new Date()) => dayOf.format(now);
const shift = (day: string, days: number) => new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

type Row = { telegramId: bigint; nick: string; hero: string; xp: number; blocked: boolean };
type Award = { key: string; xp: number };

export type Reward = { key: string; xp: number };
export type GameState = {
  /** персонаж, которого этому человеку выдал организатор */
  npc: Npc | null;
  /** null — человек ещё не выбрал ник */
  player: { nick: string; hero: string; xp: number } | null;
  /** ник, который можно предложить новому игроку: свободный */
  suggest: string;
  day: string;
  /** сделанные дела и задания дня */
  done: string[];
  daily: string[];
  /** верных ответов всего и сегодня, сколько дней подряд человек заходит */
  quiz: number;
  quizToday: number;
  streak: number;
};
export type Fault = "blocked" | "no_player" | "nick_bad" | "nick_taken" | "unknown" | "too_early" | "poor" | "done" | "not_member" | "membership_unavailable" | "photo_bad" | "no_chat" | "send_failed";

/** Дней подряд с входом, считая день day */
function streakOf(keys: ReadonlySet<string>, day: string): number {
  let n = 0;
  for (let d = day; keys.has(`visit:${d}`); d = shift(d, -1)) n++;
  return n;
}

function stateOf(row: Row | null, awards: Award[], suggest: string, day: string): Omit<GameState, "npc"> {
  const keys = new Set(awards.map((a) => a.key));
  const right = QUESTIONS.filter((q) => keys.has(`quiz:${q.id}`)).length;
  return {
    player: row && { nick: row.nick, hero: row.hero, xp: row.xp },
    suggest,
    day,
    done: [...keys].filter((k) => k.startsWith("deed:")).map((k) => k.slice(5)),
    daily: [...keys].filter((k) => k.startsWith(`day:${day}:`)).map((k) => k.slice(15)),
    quiz: right,
    quizToday: 0,
    streak: streakOf(keys, day),
  };
}

const startOfDay = (day: string) => {
  // полночь пояса мероприятия: смещение берём у самого пояса, оно меняется летом
  const noon = new Date(`${day}T12:00:00Z`);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: EVENT_TIMEZONE, hour: "2-digit", hourCycle: "h23" }).format(noon));
  return new Date(noon.getTime() - hour * 3_600_000);
};

/** Свободный ник, похожий на имя в Telegram */
async function freeNick(raw: string): Promise<string> {
  const base = [...cleanNick(raw.replace(/[^\p{L}\p{N} ._'’-]+/gu, " "))].slice(0, 16).join("").trim();
  const start = base.length >= 2 && nickFits(base) && !rude(base) ? base : "Гость";
  const like = await prisma.player.findMany({ where: { nickKey: { startsWith: nickKey(start) } }, select: { nickKey: true } });
  const used = new Set(like.map((p) => p.nickKey));
  if (start !== "Гость" && !used.has(nickKey(start))) return start;
  for (let n = start === "Гость" ? 1 : 2; ; n++) if (!used.has(nickKey(`${start} ${n}`))) return `${start} ${n}`;
}
const rude = (nick: string) => censor(nick) !== nick || /админ|admin|организатор|модератор/i.test(nick);

/** Состояние того, кто пришёл с подписью Telegram */
export const stateFor = (user: { id: number; first_name?: string; username?: string }) => gameState(user.id, user.first_name, new Date(), user.username);

export async function gameState(id: number, name = "", now = new Date(), username?: string): Promise<GameState> {
  const day = today(now);
  const npc = await npcOf(username);
  const row = await prisma.player.findUnique({ where: { telegramId: BigInt(id) }, include: { awards: { select: { key: true, xp: true, createdAt: true } } } });
  const since = startOfDay(day);
  const state: GameState = { npc, ...stateOf(row, row?.awards ?? [], row ? row.nick : await freeNick(name), day) };
  state.quizToday = row?.awards.filter((a) => a.key.startsWith("quiz:") && a.createdAt >= since).length ?? 0;
  return state;
}

/** Начислить, если такой награды ещё не было. Возвращает только новое */
async function grant(id: number, awards: Award[], now: Date): Promise<Reward[]> {
  return prisma.$transaction(async (tx) => {
    const got = await tx.playerAward.createManyAndReturn({ data: awards.map((a) => ({ ...a, telegramId: BigInt(id), createdAt: now })), skipDuplicates: true, select: { key: true, xp: true } });
    const sum = got.reduce((s, a) => s + a.xp, 0);
    if (sum) await tx.player.update({ where: { telegramId: BigInt(id) }, data: { xp: { increment: sum }, xpAt: now } });
    return got.filter((a) => a.xp > 0);
  });
}

/** Сохранить ник и персонажа и отметить вход: каждый день подряд приносит всё больше опыта */
export async function savePlayer(id: number, raw: string, hero: Hero, gold: boolean, now = new Date()): Promise<{ fault: Fault } | { rewards: Reward[] }> {
  const nick = cleanNick(raw);
  if (!nickFits(nick) || rude(nick)) return { fault: "nick_bad" };
  const known = heroesFor(gold).includes(hero) ? hero : HEROES[0];
  try {
    const row = await prisma.player.upsert({
      where: { telegramId: BigInt(id) },
      create: { telegramId: BigInt(id), nick, nickKey: nickKey(nick), hero: known },
      update: { nick, nickKey: nickKey(nick), hero: known },
    });
    if (row.blocked) return { fault: "blocked" };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { fault: "nick_taken" };
    throw e;
  }
  const day = today(now);
  const visits = await prisma.playerAward.findMany({ where: { telegramId: BigInt(id), key: { startsWith: "visit:" } }, select: { key: true } });
  const keys = new Set(visits.map((v) => v.key));
  if (keys.has(`visit:${day}`)) return { rewards: [] };
  return { rewards: await grant(id, [{ key: `visit:${day}`, xp: visitXp(streakOf(keys, shift(day, -1)) + 1) }], now) };
}

async function active(id: number) {
  const row = await prisma.player.findUnique({ where: { telegramId: BigInt(id) }, select: { blocked: true } });
  return !row ? "no_player" : row.blocked ? "blocked" : null;
}

/** Человек что-то сделал в зале: дело и заодно задание дня, если оно сегодня есть. id задания дня — «day:race» */
export async function finish(id: number, what: string, now = new Date()): Promise<{ fault: Fault } | { rewards: Reward[] }> {
  const stop = await active(id);
  if (stop) return { fault: stop };
  const day = today(now);
  const daily = what.startsWith("day:") ? what.slice(4) : what;
  const awards: Award[] = [];
  if (isDeed(what)) {
    if (what === "final") {
      const have = await prisma.playerAward.count({ where: { telegramId: BigInt(id), key: { in: BEFORE_FINAL.map((d) => `deed:${d}`) } } });
      if (have < BEFORE_FINAL.length) return { fault: "too_early" };
    }
    const price = PRICES[what];
    if (price) {
      const row = await prisma.player.findUniqueOrThrow({ where: { telegramId: BigInt(id) }, select: { xp: true, awards: { where: { key: { startsWith: "deed:" } }, select: { key: true } } } });
      const done = new Set(row.awards.map((a) => a.key.slice(5)));
      if (!done.has(what) && pointsOf(row.xp, done) < price) return { fault: "poor" };
    }
    awards.push({ key: `deed:${what}`, xp: DEEDS[what] });
  }
  // викторину дня засчитывает сам сервер, когда видит третий верный ответ
  if (isDaily(daily) && daily !== "quiz" && dailiesFor(day).includes(daily)) awards.push({ key: `day:${day}:${daily}`, xp: DAILY_XP });
  if (!awards.length) return { fault: "unknown" };
  return { rewards: await grant(id, awards, now) };
}

export type QuizCard = { id: string; level: Question["level"]; text: string; options: string[]; xp: number; left: number };
const optionsFor = (id: number, q: Question) => shuffled(q.options, `${id}:${q.id}`);

/** Следующий вопрос; null — на сегодня всё. again — завтра вернутся вопросы, где человек ошибся */
export async function nextQuestion(id: number, now = new Date()): Promise<{ fault: Fault } | { question: QuizCard | null; again: boolean }> {
  const stop = await active(id);
  if (stop) return { fault: stop };
  const day = today(now);
  const keys = new Set((await prisma.playerAward.findMany({ where: { telegramId: BigInt(id), OR: [{ key: { startsWith: "quiz:" } }, { key: { startsWith: "try:" } }] }, select: { key: true } })).map((a) => a.key));
  const open = QUESTIONS.filter((q) => !keys.has(`quiz:${q.id}`));
  const left = open.filter((q) => !keys.has(`try:${q.id}:${day}`));
  // сначала лёгкие; внутри одной трудности порядок у каждого свой
  const q = shuffled(left, `${id}`).sort((a, b) => a.level - b.level)[0];
  return { question: q ? { id: q.id, level: q.level, text: q.text, options: optionsFor(id, q), xp: QUIZ_XP[q.level], left: left.length } : null, again: open.length > 0 };
}

export async function answerQuestion(id: number, questionId: string, option: number, now = new Date()): Promise<{ fault: Fault } | { right: boolean; answer: number; ref: string; rewards: Reward[] }> {
  const stop = await active(id);
  if (stop) return { fault: stop };
  const q = QUESTIONS.find((x) => x.id === questionId);
  if (!q) return { fault: "unknown" };
  const day = today(now);
  const mine = { telegramId: BigInt(id) };
  if (await prisma.playerAward.count({ where: { ...mine, key: `quiz:${q.id}` } })) return { fault: "done" };
  const options = optionsFor(id, q);
  const answer = options.indexOf(q.options[0]);
  const right = option === answer;
  // одна попытка в день, даже если нажали дважды сразу: иначе верный ответ подбирается перебором
  const { count } = await prisma.playerAward.createMany({ data: [{ ...mine, key: `try:${q.id}:${day}`, xp: 0, createdAt: now }], skipDuplicates: true });
  if (!count) return { fault: "done" };
  const rewards = right ? await grant(id, [{ key: `quiz:${q.id}`, xp: QUIZ_XP[q.level] }], now) : [];
  if (right && dailiesFor(day).includes("quiz")) {
    const solved = await prisma.playerAward.count({ where: { ...mine, key: { startsWith: "quiz:" }, createdAt: { gte: startOfDay(day) } } });
    if (solved >= DAILY_QUIZ) rewards.push(...(await grant(id, [{ key: `day:${day}:quiz`, xp: DAILY_XP }], now)));
  }
  return { right, answer, ref: q.ref, rewards };
}

export type Period = "all" | "week" | "day";
export type TopRow = { place: number; nick: string; level: number; xp: number };
export type Top = { rows: TopRow[]; /** моё место и сколько опыта до следующего */ me: (TopRow & { next: { nick: string; left: number } | null }) | null };
const TOP = 50;

/** Рейтинг: за всё время — по опыту, за день и неделю — по тому, что набрано за это время. Закрытых в нём нет */
export async function leaderboard(id: number, period: Period, now = new Date()): Promise<Top> {
  let list: { telegramId: bigint; nick: string; total: number; xp: number }[];
  if (period === "all") {
    list = (await prisma.player.findMany({ where: { blocked: false, xp: { gt: 0 } }, orderBy: [{ xp: "desc" }, { xpAt: "asc" }], select: { telegramId: true, nick: true, xp: true } })).map((p) => ({ ...p, total: p.xp }));
  } else {
    const day = today(now);
    const weekday = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
    const since = startOfDay(period === "day" ? day : shift(day, -weekday));
    const sums = await prisma.playerAward.groupBy({ by: ["telegramId"], where: { createdAt: { gte: since }, xp: { gt: 0 }, player: { blocked: false } }, _sum: { xp: true }, _max: { createdAt: true } });
    const people = await prisma.player.findMany({ where: { telegramId: { in: sums.map((s) => s.telegramId) } }, select: { telegramId: true, nick: true, xp: true } });
    const by = new Map(people.map((p) => [p.telegramId, p]));
    list = sums
      .sort((a, b) => b._sum.xp! - a._sum.xp! || a._max.createdAt!.getTime() - b._max.createdAt!.getTime())
      .map((s) => ({ ...by.get(s.telegramId)!, total: s._sum.xp! }));
  }
  const row = (i: number): TopRow => ({ place: i + 1, nick: list[i].nick, level: levelOf(list[i].xp).level, xp: list[i].total });
  const mine = list.findIndex((p) => p.telegramId === BigInt(id));
  return {
    rows: list.slice(0, TOP).map((_, i) => row(i)),
    me: mine < 0 ? null : { ...row(mine), next: mine ? { nick: list[mine - 1].nick, left: list[mine - 1].total - list[mine].total + 1 } : null },
  };
}

export type PlayerCard = { nick: string; hero: string; xp: number; level: number; title: string; place: number; badges: string[] };
/** Что видно другим: ник, уровень и значки. Имени, ника в Telegram и ID здесь нет */
export async function playerCard(nick: string, now = new Date()): Promise<PlayerCard | null> {
  const row = await prisma.player.findUnique({ where: { nickKey: nickKey(cleanNick(nick)) }, include: { awards: { select: { key: true, xp: true } } } });
  if (!row || row.blocked) return null;
  const { done, quiz, streak } = stateOf(row, row.awards, row.nick, today(now));
  const { level } = levelOf(row.xp);
  const tally = { done: new Set(done), quiz, streak, level };
  const above = await prisma.player.count({ where: { blocked: false, OR: [{ xp: { gt: row.xp } }, { xp: row.xp, xpAt: { lt: row.xpAt } }] } });
  return { nick: row.nick, hero: row.hero, xp: row.xp, level, title: titleOf(level), place: above + 1, badges: BADGES.filter((b) => b.got(tally)).map((b) => b.id) };
}

/** Ник для общей прогулки. null — человек ещё не заходил через меню */
export async function walker(id: number): Promise<{ nick: string; blocked: boolean } | null> {
  return prisma.player.findUnique({ where: { telegramId: BigInt(id) }, select: { nick: true, blocked: true } });
}

/** Телефон пишет раз в минуту. Молчит дольше — человек закрыл приложение */
const HERE_MS = 150_000;
export async function markHere(id: number, here: boolean, now = new Date()): Promise<void> {
  await prisma.player.updateMany({ where: { telegramId: BigInt(id), blocked: false }, data: { hallAt: here ? now : null } });
}

// --- для организатора ---
export async function listPlayers(now = new Date()) {
  const rows = await prisma.player.findMany({ orderBy: [{ xp: "desc" }, { xpAt: "asc" }], take: 500 });
  const known = await prisma.user.findMany({ where: { telegramId: { in: rows.map((r) => r.telegramId) } }, select: { telegramId: true, firstName: true, lastName: true, username: true } });
  const by = new Map(known.map((u) => [u.telegramId, u]));
  return rows.map((r) => {
    const u = by.get(r.telegramId);
    return { id: String(r.telegramId), nick: r.nick, xp: r.xp, level: levelOf(r.xp).level, blocked: r.blocked, here: !!r.hallAt && now.getTime() - r.hallAt.getTime() < HERE_MS, seenAt: r.xpAt.toISOString(), name: u ? `${u.firstName} ${u.lastName}` : null, username: u?.username ?? null };
  });
}
export type AdminPlayer = Awaited<ReturnType<typeof listPlayers>>[number];

export type PlayerAction = { action: "block"; on: boolean } | { action: "rename" } | { action: "reward"; xp: number };
export async function managePlayer(adminId: number, telegramId: bigint, what: PlayerAction, now = new Date()): Promise<boolean> {
  const row = await prisma.player.findUnique({ where: { telegramId } });
  if (!row) return false;
  if (what.action === "reward") await grant(Number(telegramId), [{ key: `admin:${now.getTime()}`, xp: what.xp }], now);
  const nick = what.action === "rename" ? await freeNick("Гость") : row.nick;
  await prisma.$transaction(async (tx) => {
    if (what.action === "block") await tx.player.update({ where: { telegramId }, data: { blocked: what.on } });
    if (what.action === "rename") await tx.player.update({ where: { telegramId }, data: { nick, nickKey: nickKey(nick) } });
    await audit(tx, adminId, `player_${what.action}`, { telegramId: String(telegramId), nick: row.nick, ...(what.action === "block" && { on: what.on }), ...(what.action === "reward" && { xp: what.xp }) });
  });
  return true;
}
