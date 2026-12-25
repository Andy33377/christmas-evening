import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { ERRANDS } from "@/lib/game/errands";
import { QUESTIONS } from "@/lib/game/questions";
import { BADGES, BEFORE_FINAL, DAILY_XP, DAILIES, dailiesFor, DEEDS, EXTRA, levelCost, levelOf, MAX_LEVEL, nickFits, nickKey, SECRET, shuffled, STORY, TEAM, titleOf, TRY_OUT } from "@/lib/game/rules";
import { answerQuestion, finish, gameState, leaderboard, listPlayers, managePlayer, markHere, nextQuestion, playerCard, savePlayer, today, walker } from "@/lib/game/service";
import { ADMIN_ID, resetDb } from "./helpers/db";

const NOW = new Date("2026-12-25T10:00:00Z");
const later = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000);
const join = async (id: number, nick: string, now = NOW) => {
  const r = await savePlayer(id, nick, "a", false, now);
  if ("fault" in r) throw new Error(r.fault);
  return r.rewards;
};
const rightOption = async (id: number, questionId: string) => {
  // верный ответ узнаём из списка сервера: телефону он не приходит
  const q = QUESTIONS.find((x) => x.id === questionId)!;
  return shuffled(q.options, `${id}:${q.id}`).indexOf(q.options[0]);
};

describe("правила", () => {
  it("уровни растут до сотого, и каждый труднее прошлого", () => {
    expect(levelOf(0)).toEqual({ level: 1, into: 0, need: levelCost(1) });
    expect(levelOf(levelCost(1))).toMatchObject({ level: 2, into: 0 });
    expect(levelOf(levelCost(1) - 1)).toMatchObject({ level: 1 });
    for (let n = 1; n < MAX_LEVEL; n++) expect(levelCost(n + 1)).toBeGreaterThan(levelCost(n));
    expect(levelOf(10 ** 9).level).toBe(MAX_LEVEL);
    expect(new Set([1, 3, 5, 8, 12, 17, 25, 40, 60, 100].map(titleOf)).size).toBe(10);
  });
  it("каждое дело есть ровно в одном задании", () => {
    const parts = [...[...STORY, ...EXTRA, ...TEAM, ...SECRET, ...TRY_OUT].flatMap((q) => q.parts), ...ERRANDS.map((e) => e.id)];
    expect([...parts].sort()).toEqual(Object.keys(DEEDS).sort());
    expect(BEFORE_FINAL).not.toContain("final");
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(BADGES.length);
  });
  it("каждый день три разных задания, и за месяц встречаются все", () => {
    const days = Array.from({ length: 31 }, (_, i) => dailiesFor(`2026-12-${String(i + 1).padStart(2, "0")}`));
    for (const d of days) expect(new Set(d).size).toBe(3);
    expect(new Set(days.flat()).size).toBe(Object.keys(DAILIES).length);
    expect(new Set(days.map((d) => d.join())).size).toBeGreaterThan(5);
  });
  it("вопросы: четыре разных варианта, свой id и место в Библии", () => {
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(QUESTIONS.length);
    for (const q of QUESTIONS) {
      expect(new Set(q.options).size).toBe(4);
      expect(q.id.length).toBeLessThanOrEqual(20);
      expect(q.ref).toBeTruthy();
    }
  });
  it("верный вариант не стоит всегда на одном месте", () => {
    const at = QUESTIONS.map((q) => shuffled(q.options, `7:${q.id}`).indexOf(q.options[0]));
    for (const i of [0, 1, 2, 3]) expect(at.filter((x) => x === i).length).toBeGreaterThan(4);
  });
  it("ник", () => {
    for (const ok of ["Аня", "Ёлка 7", "Max_P", "o'Neil"]) expect(nickFits(ok)).toBe(true);
    for (const bad of ["А", "", " Аня", "я".repeat(21), "<b>", "@max", "a\nb"]) expect(nickFits(bad)).toBe(false);
    expect(nickKey("Ёлка")).toBe(nickKey("елка"));
    expect(nickKey("Mapия")).toBe(nickKey("Мария")); // латинские M, a, p
  });
});

describe("игрок", () => {
  beforeEach(() => resetDb());

  it("день меняется в полночь по Кишинёву", () => {
    expect(today(new Date("2026-12-24T21:59:00Z"))).toBe("2026-12-24");
    expect(today(new Date("2026-12-24T22:01:00Z"))).toBe("2026-12-25");
  });
  it("ник предлагается из имени и не повторяется, брань и «админ» не проходят", async () => {
    expect(await gameState(1, "Анна", NOW)).toMatchObject({ player: null, suggest: "Анна" });
    await join(1, "  Анна ");
    expect(await gameState(1, "Анна", NOW)).toMatchObject({ player: { nick: "Анна", hero: "a" } });
    expect((await gameState(2, "Анна", NOW)).suggest).toBe("Анна 2");
    expect((await gameState(2, "🎄", NOW)).suggest).toBe("Гость 1");
    expect(await savePlayer(2, "аННа", "b", false, NOW)).toEqual({ fault: "nick_taken" });
    for (const nick of ["Админ", "сука", "x"]) expect(await savePlayer(2, nick, "b", false, NOW)).toEqual({ fault: "nick_bad" });
    await join(1, "Аня"); // сменить свой ник можно
    expect((await walker(1))?.nick).toBe("Аня");
  });
  it("жёлтый свитер получают только свои", async () => {
    await savePlayer(1, "Анна", "g", false, NOW);
    await savePlayer(2, "Иван", "g", true, NOW);
    expect([(await gameState(1)).player?.hero, (await gameState(2)).player?.hero]).toEqual(["a", "g"]);
  });
  it("за вход каждый день подряд опыта всё больше, пропуск начинает счёт заново", async () => {
    expect(await join(1, "Анна")).toEqual([{ key: "visit:2026-12-25", xp: 10 }]);
    expect(await join(1, "Анна", later(1))).toEqual([]);
    expect((await join(1, "Анна", later(24)))[0].xp).toBe(15);
    expect((await gameState(1, "", later(24))).streak).toBe(2);
    expect((await join(1, "Анна", later(24 * 4)))[0].xp).toBe(10);
  });
  it("награда за дело один раз, даже если нажали пять раз сразу", async () => {
    await join(1, "Анна");
    const all = await Promise.all(Array.from({ length: 5 }, () => finish(1, "bible", NOW)));
    expect(all.flatMap((r) => ("rewards" in r ? r.rewards : []))).toEqual([{ key: "deed:bible", xp: DEEDS.bible }]);
    expect((await gameState(1, "", NOW)).player?.xp).toBe(10 + DEEDS.bible);
  });
  it("звезду над яслями не повесить, пока не сделано остальное", async () => {
    await join(1, "Анна");
    expect(await finish(1, "final", NOW)).toEqual({ fault: "too_early" });
    for (const d of BEFORE_FINAL) await finish(1, d, NOW);
    expect(await finish(1, "final", NOW)).toMatchObject({ rewards: [{ key: "deed:final", xp: DEEDS.final }] });
    expect((await playerCard("анна", NOW))?.badges).toEqual(expect.arrayContaining(["story", "star", "music"]));
  });
  it("за регистрацию платят баллами: без них нельзя, платят один раз, опыт остаётся", async () => {
    await join(1, "Анна");
    expect(await finish(1, "register", NOW)).toEqual({ fault: "poor" });
    for (const what of ["carols", "park", "guest"]) expect(await finish(1, what, NOW)).toHaveProperty("rewards");
    const before = (await gameState(1, "", NOW)).player!.xp;
    expect(await finish(1, "register", NOW)).toEqual({ rewards: [{ key: "deed:register", xp: DEEDS.register }] });
    expect(await finish(1, "register", NOW)).toEqual({ rewards: [] });
    expect((await gameState(1, "", NOW)).player!.xp).toBe(before + DEEDS.register);
  });
  it("задание дня засчитывается только в свой день и отдельно от самого дела", async () => {
    await join(1, "Анна");
    const day = Array.from({ length: 40 }, (_, i) => later(24 * i)).find((d) => dailiesFor(today(d)).includes("race") && !dailiesFor(today(d)).includes("lost"))!;
    const first = await finish(1, "race", day);
    expect(first).toEqual({ rewards: expect.arrayContaining([{ key: "deed:race", xp: DEEDS.race }, { key: `day:${today(day)}:race`, xp: DAILY_XP }]) });
    expect(await finish(1, "race", day)).toEqual({ rewards: [] });
    expect(await finish(1, "lost", day)).toEqual({ fault: "unknown" });
    for (const bad of ["day:quiz", "constructor", "visit:2026-12-25", ""]) expect(await finish(1, bad, day)).toEqual({ fault: "unknown" });
  });
  it("без ника и закрытым играть нельзя", async () => {
    expect(await finish(1, "bible", NOW)).toEqual({ fault: "no_player" });
    await join(1, "Анна");
    await managePlayer(ADMIN_ID, 1n, { action: "block", on: true });
    expect(await finish(1, "bible", NOW)).toEqual({ fault: "blocked" });
    expect(await savePlayer(1, "Анна", "a", false, NOW)).toEqual({ fault: "blocked" });
    expect(await nextQuestion(1, NOW)).toEqual({ fault: "blocked" });
    expect(await playerCard("Анна")).toBeNull();
    expect((await leaderboard(1, "all", NOW)).rows).toEqual([]);
  });
});

describe("викторина", () => {
  beforeEach(async () => {
    await resetDb();
    await join(1, "Анна");
  });
  const card = async (now = NOW) => {
    const r = await nextQuestion(1, now);
    if ("fault" in r) throw new Error(r.fault);
    return r;
  };

  it("вопрос приходит без ответа; верный ответ даёт опыт один раз", async () => {
    const { question } = await card();
    expect(question).toMatchObject({ level: 1, xp: 10, left: QUESTIONS.length });
    expect(Object.keys(question!).sort()).toEqual(["id", "left", "level", "options", "text", "xp"]);
    const option = await rightOption(1, question!.id);
    const r = await Promise.all([answerQuestion(1, question!.id, option, NOW), answerQuestion(1, question!.id, option, NOW)]);
    expect(r).toContainEqual(expect.objectContaining({ right: true, answer: option, rewards: [{ key: `quiz:${question!.id}`, xp: 10 }] }));
    expect(r).toContainEqual({ fault: "done" });
    expect((await gameState(1, "", NOW)).quiz).toBe(1);
    expect((await card()).question!.id).not.toBe(question!.id);
  });
  it("после ошибки ответ не подобрать: вопрос вернётся завтра", async () => {
    const { question } = await card();
    const option = await rightOption(1, question!.id);
    expect(await answerQuestion(1, question!.id, (option + 1) % 4, NOW)).toMatchObject({ right: false, answer: option, rewards: [] });
    expect(await answerQuestion(1, question!.id, option, NOW)).toEqual({ fault: "done" });
    expect((await card()).question!.left).toBe(QUESTIONS.length - 1);
    expect((await card(later(24))).question!.left).toBe(QUESTIONS.length);
    expect(await answerQuestion(1, question!.id, option, later(24))).toMatchObject({ right: true });
  });
  it("три верных за день — задание дня", async () => {
    const day = Array.from({ length: 40 }, (_, i) => later(24 * i)).find((d) => dailiesFor(today(d)).includes("quiz"))!;
    const got = [];
    for (const q of QUESTIONS.slice(0, 4)) {
      const r = await answerQuestion(1, q.id, await rightOption(1, q.id), day);
      if ("rewards" in r) got.push(r.rewards.map((x) => x.key.split(":")[0]).join("+"));
    }
    expect(got).toEqual(["quiz", "quiz", "quiz+day", "quiz"]);
    expect(await gameState(1, "", day)).toMatchObject({ quizToday: 4, daily: ["quiz"] });
  });
  it("все вопросы отвечены — больше нечего", async () => {
    for (const q of QUESTIONS) await answerQuestion(1, q.id, await rightOption(1, q.id), NOW);
    expect(await nextQuestion(1, NOW)).toEqual({ question: null, again: false });
  });
});

describe("рейтинг и организатор", () => {
  beforeEach(() => resetDb());

  it("место, опыт до следующего, день и неделя", async () => {
    await join(1, "Анна", later(-24 * 10));
    for (const d of ["bible", "slides"]) await finish(1, d, later(-24 * 10));
    await join(2, "Борис");
    await finish(2, "bible", NOW);
    await join(3, "Вера");
    const all = await leaderboard(2, "all", NOW);
    expect(all.rows.map((r) => [r.place, r.nick, r.xp])).toEqual([[1, "Анна", 60], [2, "Борис", 50], [3, "Вера", 10]]);
    expect(all.me).toMatchObject({ place: 2, next: { nick: "Анна", left: 11 } });
    expect((await leaderboard(1, "day", NOW)).rows.map((r) => r.nick)).toEqual(["Борис", "Вера"]);
    expect((await leaderboard(1, "week", NOW)).me).toBeNull();
    expect((await leaderboard(2, "day", NOW)).me).toMatchObject({ place: 1, next: null });
  });
  it("карточка игрока не выдаёт Telegram", async () => {
    await join(77001122, "Анна");
    const card = await playerCard("Анна", NOW);
    expect(card).toEqual({ nick: "Анна", hero: "a", xp: 10, level: 1, title: "Гость", place: 1, badges: [] });
    expect(JSON.stringify(await leaderboard(5, "all", NOW))).not.toContain("77001122");
  });
  it("организатор сбрасывает ник, награждает и закрывает; всё в журнале", async () => {
    await join(1, "Анна");
    await managePlayer(ADMIN_ID, 1n, { action: "rename" });
    await managePlayer(ADMIN_ID, 1n, { action: "reward", xp: 50 }, NOW);
    await managePlayer(ADMIN_ID, 1n, { action: "block", on: true });
    expect(await listPlayers()).toEqual([expect.objectContaining({ id: "1", nick: "Гость 1", xp: 60, blocked: true, here: false })]);
    expect((await prisma.auditLog.findMany({ orderBy: { id: "asc" } })).map((l) => l.action)).toEqual(["player_rename", "player_reward", "player_block"]);
    expect(await managePlayer(ADMIN_ID, 9n, { action: "rename" })).toBe(false);
  });
  it("кто сейчас в зале: вышел или замолчал — в списке нет, закрытого не отмечаем", async () => {
    await join(1, "Анна");
    const here = async (now: Date) => (await listPlayers(now)).map((p) => p.here);
    expect(await here(NOW)).toEqual([false]);
    await markHere(1, true, NOW);
    expect(await here(new Date(NOW.getTime() + 60_000))).toEqual([true]);
    expect(await here(new Date(NOW.getTime() + 200_000))).toEqual([false]);
    await markHere(1, false, NOW);
    expect(await here(NOW)).toEqual([false]);
    await managePlayer(ADMIN_ID, BigInt(1), { action: "block", on: true }, NOW);
    await markHere(1, true, NOW);
    await markHere(2, true, NOW); // кого нет среди игроков, тот не появляется
    expect(await here(NOW)).toEqual([false]);
  });
});
