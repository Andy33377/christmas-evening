import { afterEach, describe, expect, it } from "vitest";
import { ALEXANDER, alexanderStart, ANATOLY, anatolyStart, createKolya, findWay, kolyaStart } from "@/lib/kolya";
import { PARTS } from "@/lib/rooms";
import { astray, floorAt, free, LOOSE, openPart, partAt, pinChairs, putChair, resetWalk } from "@/lib/walk";

/** одинаковая «случайность» в каждом запуске */
const seeded = (n = 7) => () => (n = (n * 16807) % 2147483647) / 2147483647;
const spot = (x: number, z: number, feet = 0) => ({ x, z, feet: floorAt({ x, z }, feet) });

describe("дядя Коля", { timeout: 40_000 }, () => {
  afterEach(resetWalk);

  it("находит дорогу из зала на нижний этаж и обратно, а в закрытую часть не идёт", () => {
    const from = spot(0, 1.8);
    const youth = LOOSE.find((c) => c.part === "cellar")!;
    const to = { x: youth.x, z: youth.z, feet: youth.y };
    expect(findWay(from, to, 1)(1e6)).toBeNull();
    PARTS.forEach(openPart);
    const path = findWay(from, to, 1)(1e6)!;
    expect(path.length).toBeGreaterThan(20);
    for (let i = 1; i < path.length; i++) expect(Math.abs(path[i].feet - path[i - 1].feet)).toBeLessThan(0.3);
    expect(findWay(path.at(-1)!, from)(1e6)).not.toBeNull();
  });

  it("расставляет сдвинутые стулья, занятые не трогает", () => {
    PARTS.forEach(openPart);
    const hall = LOOSE.filter((c) => c.part === "hall");
    const [a, b, c] = [hall[3], hall[40], hall[90]];
    // стулья отодвинуты назад, где есть место
    for (const q of [a, b, c]) putChair(q, { x: q.x + Math.sin(q.yaw) * 0.3, z: q.z + Math.cos(q.yaw) * 0.3 });
    pinChairs((id) => id === c.id);
    const k = createKolya(spot(0, 1.8), seeded());
    let steps = 0;
    while ((astray(a) || astray(b)) && steps++ < 60 * 180) k.step(1 / 30, null);
    expect(astray(a) || astray(b)).toBe(false);
    expect(astray(c)).toBe(true);
  });

  it("за десять минут обходит разные помещения, не проваливается и не застревает", () => {
    PARTS.forEach(openPart);
    const k = createKolya(spot(0, 1.8), seeded(11));
    const been = new Set<string>();
    let [still, worst] = [0, 0];
    for (let i = 0; i < 10 * 60 * 20; i++) {
      const was = k.me.at;
      k.step(1 / 20, null);
      const { at, feet } = k.me;
      const gone = Math.hypot(at.x - was.x, at.z - was.z);
      expect(gone).toBeLessThan(0.08);
      still = gone < 1e-4 ? still + 1 : 0;
      worst = Math.max(worst, still);
      if (i % 20 === 0) {
        been.add(partAt(at, feet));
        // угол можно задеть на сантиметр-два, но не войти в стену или стол
        const clear = [[0, 0], [0.04, 0], [-0.04, 0], [0, 0.04], [0, -0.04]].some(([x, z]) => free({ x: at.x + x, z: at.z + z }, feet, { chairs: false, doors: false }));
        expect([clear, at, feet]).toEqual([true, at, feet]);
      }
    }
    expect(been.size).toBeGreaterThan(3);
    expect(worst).toBeLessThan(20 * 20);
  });

  it("на «Салам» останавливается, поворачивается к человеку и отвечает", () => {
    const k = createKolya(spot(0, 1.8), seeded());
    const you = { x: 0, z: 2.6, feet: 0, yaw: 0 };
    expect(k.salam()).toBe(true);
    expect(k.salam()).toBe(false);
    for (let i = 0; i < 45; i++) k.step(1 / 30, you);
    expect(k.me.pace).toBeLessThan(0.05);
    expect(Math.cos(k.me.yaw - Math.atan2(k.me.at.x - you.x, k.me.at.z - you.z))).toBeGreaterThan(0.98);
    expect(k.me.says?.text).toBeTruthy();
    for (let i = 0; i < 90; i++) k.step(1 / 30, you);
    expect(k.me.shake).toBe(-1);
  });

  it("каждый начинает на свободном месте: и пока открыт только зал, и когда открыто всё", () => {
    for (const all of [false, true]) {
      if (all) PARTS.forEach(openPart);
      for (const at of [kolyaStart(), anatolyStart(), alexanderStart()]) expect([free(at, at.feet), at]).toEqual([true, at]);
    }
  });

  it("брат Александр гуляет по церкви, здоровается и стульев не трогает", () => {
    PARTS.forEach(openPart);
    const a = LOOSE.filter((c) => c.part === "hall")[3];
    putChair(a, { x: a.x, z: a.z + 0.25 });
    const k = createKolya(alexanderStart(), seeded(5), ALEXANDER);
    expect(k.salam()).toBe(true);
    let gone = 0;
    for (let i = 0; i < 4 * 60 * 20; i++) {
      const was = k.me.at;
      k.step(1 / 20, null);
      gone += Math.hypot(k.me.at.x - was.x, k.me.at.z - was.z);
      expect(k.me.sweep).toBe(0);
    }
    expect(gone).toBeGreaterThan(25);
    expect(astray(a)).toBe(true);
  });

  it("брат Анатолий гуляет, бывает во дворе и стульев не трогает", () => {
    PARTS.forEach(openPart);
    const a = LOOSE.filter((c) => c.part === "hall")[3];
    putChair(a, { x: a.x + Math.sin(a.yaw) * 0.3, z: a.z + Math.cos(a.yaw) * 0.3 });
    const k = createKolya(anatolyStart(), seeded(6), ANATOLY);
    const been = new Set<string>();
    let gone = 0;
    for (let i = 0; i < 6 * 60 * 20; i++) {
      const was = k.me.at;
      k.step(1 / 20, null);
      gone += Math.hypot(k.me.at.x - was.x, k.me.at.z - was.z);
      expect(k.me.sweep).toBe(0);
      if (i % 20 === 0) been.add(partAt(k.me.at, k.me.feet));
    }
    expect(gone).toBeGreaterThan(40);
    expect(been.has("yard")).toBe(true);
    expect(been.size).toBeGreaterThan(1);
    expect(astray(a)).toBe(true);
  });
});
