import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { draw, isValidDraw } from "@/lib/friend/draw";
import {
  addLatePlayer,
  endTrial,
  startTrial,
  archiveRound,
  generateRound,
  getFriendAdminState,
  getMyFriend,
  openMyFriend,
  publishRound,
  setExclusion,
  setNoMalePairs, tagUnmarked,
  revealPairs,
  withdrawPlayer,
} from "@/lib/friend/service";
import { listGuests, updateGuest } from "@/lib/guests/service";
import { ADMIN_ID, resetDb } from "./helpers/db";

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe("алгоритм", () => {
  it.each([2, 3, 4, 57, 180])("%i участников: каждый дарит и получает ровно один раз", (n) => {
    for (let i = 0; i < 50; i++) expect(isValidDraw(range(n), draw(range(n))!)).toBe(true);
  });

  it("находит единственное решение при жёстких запретах и сообщает о невозможном", () => {
    // разрешён только цикл 1→2→…→8→1
    const ids = range(8);
    const banned = ids.flatMap((g) => ids.filter((r) => r !== g && r !== (g % 8) + 1).map((r) => ({ giverId: g, receiverId: r })));
    expect(draw(ids, banned)!.every((p) => p.receiverId === (p.giverId % 8) + 1)).toBe(true);
    expect(draw([1, 2], [{ giverId: 1, receiverId: 2 }])).toBeNull();
    expect(draw([1])).toBeNull();
    // двое могут дарить только одному и тому же
    expect(draw([1, 2, 3], [{ giverId: 1, receiverId: 2 }, { giverId: 2, receiverId: 1 }])).toBeNull();
  });

  it("результаты распределены примерно равномерно", () => {
    const seen = new Map<number, number>();
    for (let i = 0; i < 3000; i++) {
      const r = draw(range(4))!.find((p) => p.giverId === 1)!.receiverId;
      seen.set(r, (seen.get(r) ?? 0) + 1);
    }
    for (const r of [2, 3, 4]) expect(Math.abs(seen.get(r)! - 1000)).toBeLessThan(200);
  });
});

describe("жеребьёвка", () => {
  beforeEach(() => resetDb());
  afterAll(() => prisma.$disconnect());

  /** Участник i: id = i, telegramId = 1000 + i */
  async function seed(n: number, pending = 0) {
    for (const i of range(n + pending)) {
      const status = i <= n ? ({ registration: "CONFIRMED", game: "PARTICIPATING" } as const) : {};
      await prisma.participant.create({ data: { fullName: `Гость ${i}`, telegramId: BigInt(1000 + i), link: "LINKED", ...status } });
    }
  }
  const pairs = () => prisma.secretFriendAssignment.findMany({ where: { round: { status: { in: ["GENERATED", "PUBLISHED"] } } } });
  const user = (i: number) => ({ id: 1000 + i });

  it("проба идёт только на администраторах, настоящая жеребьёвка — своим чередом", async () => {
    await seed(4);
    await prisma.admin.create({ data: { telegramId: BigInt(ADMIN_ID), role: "SUPERADMIN" } });
    await prisma.admin.create({ data: { telegramId: BigInt(1001), username: "helper" } }); // администратор, который ещё и играет
    await prisma.adminInvite.create({ data: { username: "new_admin", role: "VIEWER" } });
    const boss = String(ADMIN_ID);
    expect((await getFriendAdminState()).admins.map((a) => [a.name, a.entered])).toEqual([[`Администратор ${ADMIN_ID}`, true], ["Гость 1", true], ["@new_admin", false]]);
    expect(await startTrial(ADMIN_ID, boss, boss)).toEqual({ ok: false, error: "same" });
    expect(await startTrial(ADMIN_ID, boss, "1002"), "гостя показать нельзя").toEqual({ ok: false, error: "not_found" });
    expect(await startTrial(ADMIN_ID, "1002", boss), "гость не проверяет").toEqual({ ok: false, error: "not_found" });
    expect(await startTrial(ADMIN_ID, boss, "@new_admin")).toEqual({ ok: true });
    // администратора нет в списке участников, но пробу он видит
    expect(await getMyFriend({ id: ADMIN_ID })).toEqual({ status: "ready", trial: true });
    expect(await openMyFriend({ id: ADMIN_ID })).toEqual({ status: "opened", recipient: "@new_admin", trial: true });
    for (const i of range(4)) expect(await openMyFriend(user(i))).toEqual({ status: "waiting" });
    expect(await getFriendAdminState()).toMatchObject({ status: "DRAFT", counts: { assigned: 0, viewed: 0 }, trial: { receiver: "@new_admin", viewed: true } });
    await endTrial(ADMIN_ID);
    expect(await getMyFriend({ id: ADMIN_ID })).toEqual({ status: "unknown" });

    await startTrial(ADMIN_ID, "1001", boss);
    await setNoMalePairs(ADMIN_ID, false);
    expect(await generateRound(ADMIN_ID)).toMatchObject({ ok: true, count: 4 });
    expect(await openMyFriend(user(1))).toMatchObject({ status: "opened", trial: true });
    await publishRound(ADMIN_ID);
    // проба исчезла: у всех настоящий, ещё не открытый результат
    for (const i of range(4)) expect(await getMyFriend(user(i))).toEqual({ status: "ready" });
    expect(await startTrial(ADMIN_ID, "1001", boss)).toEqual({ ok: false, error: "published" });
  });

  it("ожидающие не участвуют; до публикации результата не видно", async () => {
    await seed(5, 2);
    expect(await generateRound(ADMIN_ID)).toEqual({ ok: true, count: 5 });
    expect((await pairs()).some((p) => p.giverId > 5 || p.receiverId > 5)).toBe(false);
    expect(await getMyFriend(user(1))).toEqual({ status: "waiting" });
    expect(await openMyFriend(user(1))).toEqual({ status: "waiting" });
    expect(await getMyFriend(user(6))).toEqual({ status: "registration_pending" });
  });

  it("после публикации каждый видит только своего получателя и только открыв подарок", async () => {
    await seed(5);
    await generateRound(ADMIN_ID);
    expect(await publishRound(ADMIN_ID)).toEqual({ ok: true });
    const p = (await pairs()).find((x) => x.giverId === 2)!;
    expect(await getMyFriend(user(2))).toEqual({ status: "ready" });
    expect(await openMyFriend(user(2))).toEqual({ status: "opened", recipient: `Гость ${p.receiverId}`, username: null });
    expect(await getMyFriend(user(2))).toEqual({ status: "opened", recipient: `Гость ${p.receiverId}`, username: null });
    expect(await openMyFriend({ id: 777 })).toEqual({ status: "unknown" });
  });

  it("вместе с именем приходит username получателя: из Telegram, если привязан, иначе из списка", async () => {
    await seed(3);
    await generateRound(ADMIN_ID);
    await publishRound(ADMIN_ID);
    const { receiverId } = (await pairs()).find((x) => x.giverId === 1)!;
    const set = (data: object) => prisma.participant.update({ where: { id: receiverId }, data });
    await set({ username: "from_list", telegramUsername: "from_tg", telegramName: "Анна Белова" });
    expect(await getMyFriend(user(1))).toEqual({ status: "ready" });
    expect(await openMyFriend(user(1))).toEqual({ status: "opened", recipient: `Гость ${receiverId}`, username: "from_tg" });
    await set({ fullName: "@from_list" }); // в списке был только username
    expect(await getMyFriend(user(1))).toMatchObject({ recipient: "Анна Белова" });
    await set({ link: "UNLINKED" });
    expect(await getMyFriend(user(1))).toMatchObject({ username: "from_list" });
  });

  it("видно, кто ещё не открыл получателя, — для напоминания, без раскрытия пар", async () => {
    await seed(4);
    await generateRound(ADMIN_ID);
    expect((await getFriendAdminState()).notOpened).toEqual([]);
    expect((await listGuests()).every((g) => g.friendOpened === null)).toBe(true);
    await publishRound(ADMIN_ID);
    await openMyFriend(user(1));
    const state = await getFriendAdminState();
    expect(state.counts.viewed).toBe(1);
    expect(state.notOpened.map((x) => x.fullName).sort()).toEqual(["Гость 2", "Гость 3", "Гость 4"]);
    expect(JSON.stringify(state.notOpened)).not.toContain("receiver");
    const guests = await listGuests();
    expect(guests.find((g) => g.fullName === "Гость 1")!.friendOpened).toBe(true);
    expect(guests.filter((g) => g.friendOpened === false)).toHaveLength(3);
    const all = await revealPairs(ADMIN_ID);
    expect(all.find((x) => x.giver === "Гость 1")!.opened).toBe(true);
    expect(all.filter((x) => !x.opened)).toHaveLength(3);
  });

  it("неподтверждённая привязка не даёт результата", async () => {
    await seed(3);
    await prisma.participant.update({ where: { id: 1 }, data: { link: "VERIFICATION_REQUIRED" } });
    await generateRound(ADMIN_ID);
    await publishRound(ADMIN_ID);
    expect(await openMyFriend(user(1))).toEqual({ status: "verification" });
    expect((await pairs()).find((a) => a.giverId === 1)!.viewedAt).toBeNull();
  });

  it("после публикации повторная жеребьёвка и публикация заблокированы", async () => {
    await seed(4);
    await generateRound(ADMIN_ID);
    await generateRound(ADMIN_ID); // черновик перегенерировать можно
    await publishRound(ADMIN_ID);
    const before = await pairs();
    expect(await generateRound(ADMIN_ID)).toEqual({ ok: false, error: "published" });
    expect(await publishRound(ADMIN_ID)).toEqual({ ok: false, error: "published" });
    expect(await pairs()).toEqual(before);
    expect(await archiveRound(ADMIN_ID)).toEqual({ ok: true });
    expect((await generateRound(ADMIN_ID)).ok).toBe(true);
  });

  it("изменился состав — старый черновик опубликовать нельзя", async () => {
    await seed(4, 1);
    await generateRound(ADMIN_ID);
    await updateGuest(ADMIN_ID, 5, { registration: "CONFIRMED", game: "PARTICIPATING" });
    expect((await getFriendAdminState()).valid).toBe(false);
    expect(await publishRound(ADMIN_ID)).toEqual({ ok: false, error: "stale" });
  });

  it("запреты соблюдаются, невозможная жеребьёвка — понятный отказ", async () => {
    await seed(2);
    await setExclusion(ADMIN_ID, 1, 2, true);
    expect(await generateRound(ADMIN_ID)).toEqual({ ok: false, error: "impossible" });
  });

  describe("парни не дарят парням", () => {
    /** Первые m участников — парни, остальные девушки */
    async function mixed(m: number, f: number) {
      await seed(m + f);
      await prisma.participant.updateMany({ where: { id: { lte: m } }, data: { gender: "MALE" } });
      await prisma.participant.updateMany({ where: { id: { gt: m } }, data: { gender: "FEMALE" } });
      await setNoMalePairs(ADMIN_ID, true);
    }
    const clean = async (m: number) => (await pairs()).every((p) => p.giverId > m || p.receiverId > m);

    it("каждому парню достаётся девушка, в том числе когда их поровну", async () => {
      await mixed(20, 37);
      for (let i = 0; i < 5; i++) {
        expect((await generateRound(ADMIN_ID)).ok).toBe(true);
        expect(await clean(20)).toBe(true);
      }
      await prisma.participant.updateMany({ where: { id: { in: [57, 56, 55, 54, 53, 52, 51, 50, 49, 48, 47, 46, 45, 44, 43, 42, 41] } }, data: { game: "DECLINED" } });
      expect(await generateRound(ADMIN_ID)).toEqual({ ok: true, count: 40 });
      expect(await clean(20)).toBe(true);
    });

    it("без отметок и при перевесе парней жеребьёвка не проводится", async () => {
      await mixed(3, 2);
      expect(await generateRound(ADMIN_ID)).toEqual({ ok: false, error: "too_many_males" });
      await updateGuest(ADMIN_ID, 1, { gender: null });
      expect(await generateRound(ADMIN_ID)).toEqual({ ok: false, error: "gender_missing" });
      await setNoMalePairs(ADMIN_ID, false);
      expect((await generateRound(ADMIN_ID)).ok).toBe(true);
      await setNoMalePairs(ADMIN_ID, true);
      expect(await publishRound(ADMIN_ID)).toEqual({ ok: false, error: "gender_missing" });
    });

    it("отметка списком не трогает уже отмеченных и тех, кого нет в списке", async () => {
      await seed(4);
      await prisma.participant.updateMany({ data: { gender: null } });
      await updateGuest(ADMIN_ID, 1, { gender: "MALE" });
      expect(await tagUnmarked(ADMIN_ID, [1, 2, 3], "FEMALE")).toEqual({ ok: true, count: 2 });
      expect((await prisma.participant.findMany({ orderBy: { id: "asc" } })).map((p) => p.gender)).toEqual(["MALE", "FEMALE", "FEMALE", null]);
    });

    it("выход и позднее добавление тоже соблюдают правило", async () => {
      await mixed(4, 8);
      await generateRound(ADMIN_ID);
      await publishRound(ADMIN_ID);
      // выводим девушку, которая стоит между двумя: замена не должна свести парней
      for (const id of [5, 6]) {
        const r = await withdrawPlayer(ADMIN_ID, id);
        expect(r.ok).toBe(true);
        expect(await clean(4)).toBe(true);
      }
      expect(isValidDraw([1, 2, 3, 4, 7, 8, 9, 10, 11, 12], await pairs())).toBe(true);
      await prisma.participant.create({ data: { fullName: "Новый", gender: "MALE" } }); // id 13
      expect((await addLatePlayer(ADMIN_ID, 13)).ok).toBe(true);
      expect((await pairs()).every((p) => ![1, 2, 3, 4, 13].includes(p.giverId) || ![1, 2, 3, 4, 13].includes(p.receiverId))).toBe(true);
    });
  });

  it("одновременный запуск двумя администраторами оставляет одну жеребьёвку", async () => {
    await seed(6);
    await Promise.all([generateRound(1), generateRound(2), generateRound(3)]);
    expect(await prisma.secretFriendRound.count()).toBe(1);
    expect(await pairs()).toHaveLength(6);
  });

  it("выбывший после публикации: меняется одна пара, а если он и даритель дарили друг другу — две", async () => {
    await seed(6);
    await generateRound(ADMIN_ID);
    await publishRound(ADMIN_ID);
    const before = await pairs();
    // статус напрямую сменить нельзя
    expect(await updateGuest(ADMIN_ID, 3, { game: "DECLINED" })).toEqual({ ok: false, error: "in_published_round" });
    const mutual = before.find((a) => a.receiverId === 3)!.giverId === before.find((a) => a.giverId === 3)!.receiverId;
    expect(await withdrawPlayer(ADMIN_ID, 3)).toEqual({ ok: true });
    const after = await pairs();
    expect(isValidDraw([1, 2, 4, 5, 6], after)).toBe(true);
    expect(after.filter((a) => !before.some((b) => b.giverId === a.giverId && b.receiverId === a.receiverId))).toHaveLength(mutual ? 2 : 1);
  });

  it("опоздавший встраивается, не трогая тех, кто уже открыл подарок", async () => {
    await seed(4, 1);
    await generateRound(ADMIN_ID);
    await publishRound(ADMIN_ID);
    for (const i of [1, 2, 3]) await openMyFriend(user(i));
    const before = await pairs();
    expect(await addLatePlayer(ADMIN_ID, 5)).toEqual({ ok: true });
    const after = await pairs();
    expect(isValidDraw([1, 2, 3, 4, 5], after)).toBe(true);
    for (const i of [1, 2, 3]) expect(after.find((a) => a.giverId === i)!.receiverId).toBe(before.find((a) => a.giverId === i)!.receiverId);
    expect(await addLatePlayer(ADMIN_ID, 5)).toEqual({ ok: false, error: "already_playing" });
  });

  it("все уже открыли — опоздавшего добавляем только с явным подтверждением", async () => {
    await seed(3, 1);
    await generateRound(ADMIN_ID);
    await publishRound(ADMIN_ID);
    for (const i of [1, 2, 3]) await openMyFriend(user(i));
    expect(await addLatePlayer(ADMIN_ID, 4)).toEqual({ ok: false, error: "all_viewed" });
    expect(await addLatePlayer(ADMIN_ID, 4, true)).toEqual({ ok: true });
    expect(isValidDraw([1, 2, 3, 4], await pairs())).toBe(true);
  });

  it("база сама не допускает назначения себе и двойных назначений", async () => {
    await seed(3);
    const round = await prisma.secretFriendRound.create({ data: { status: "GENERATED" } });
    const add = (giverId: number, receiverId: number) => prisma.secretFriendAssignment.create({ data: { roundId: round.id, giverId, receiverId } });
    await expect(add(1, 1)).rejects.toThrow();
    await add(1, 2);
    await expect(add(1, 3)).rejects.toThrow();
    await expect(add(3, 2)).rejects.toThrow();
    await expect(prisma.secretFriendRound.create({ data: { status: "PUBLISHED" } })).rejects.toThrow();
  });
});
