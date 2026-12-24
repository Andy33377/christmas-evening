import { afterEach, describe, expect, it } from "vitest";
import { createKolya, findWay } from "@/lib/kolya";
import { PARTS } from "@/lib/rooms";
import { astray, floorAt, free, LOOSE, openPart, partAt, pinChairs, putChair, resetWalk } from "@/lib/walk";

/** одинаковая «случайность» в каждом запуске */
const seeded = (n = 7) => () => (n = (n * 16807) % 2147483647) / 2147483647;
const spot = (x: number, z: number, feet = 0) => ({ x, z, feet: floorAt({ x, z }, feet) });

describe("дядя Коля", () => {
  afterEach(resetWalk);

  it("находит дорогу из зала на нижний этаж и обратно, а в закрытую часть не идёт", () => {
    const from = spot(1.6, 1.8);
    const youth = LOOSE.find((c) => c.part === "cellar")!;
    const to = { x: youth.x, z: youth.z, feet: youth.y };
    expect(findWay(from, to, 1)(1e6)).toBeNull();
    PARTS.forEach(openPart);
    const path = findWay(from, to, 1)(1e6)!;
    expect(path.length).toBeGreaterThan(20);
    for (let i = 1; i < path.length; i++) expect(Math.abs(path[i].feet - path[i - 1].feet)).toBeLessThan(0.3);
    expect(findWay(path.at(-1)!, from)(1e6)).not.toBeNull();
  });

  it("поднимает упавшие и расставляет сдвинутые стулья, занятые не трогает", () => {
    PARTS.forEach(openPart);
    const hall = LOOSE.filter((c) => c.part === "hall");
    const [a, b, c] = [hall[3], hall[40], hall[90]];
    // стулья отодвинуты назад и уронены там, где есть место
    for (const [q, tip] of [[a, 1], [b, 0], [c, 0]] as const) putChair(q, { x: q.x + Math.sin(q.yaw) * 0.3, z: q.z + Math.cos(q.yaw) * 0.3, tip });
    pinChairs((id) => id === c.id);
    const k = createKolya(spot(1.6, 1.8), seeded());
    let steps = 0;
    while ((astray(a) || astray(b)) && steps++ < 60 * 180) k.step(1 / 30, null);
    expect(astray(a) || astray(b)).toBe(false);
    expect(astray(c)).toBe(true);
  });

  it("за десять минут обходит разные помещения, не проваливается и не застревает", () => {
    PARTS.forEach(openPart);
    const k = createKolya(spot(1.6, 1.8), seeded(11));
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
});
