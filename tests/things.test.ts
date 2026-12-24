import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { STAR_PARTS } from "@/lib/game/rules";
import { isPart, LOST_SPOTS, lostSpot, MIRROR, nextGift, RACE, thingAhead, thingsFor } from "@/lib/game/things";
import { free, move, openPart, resetWalk, sight, WALK, WALK_START, type Spot } from "@/lib/walk";

const STEP = 0.1;
/** Сколько метров идти до каждой точки зала от места, где начинается прогулка */
function paths(from: Spot): Map<string, { at: Spot; far: number }> {
  const key = (i: number, j: number) => `${i},${j}`;
  const seen = new Map([[key(0, 0), { at: from, far: 0 }]]);
  const queue: [number, number][] = [[0, 0]];
  for (let n = 0; n < queue.length; n++) {
    const [i, j] = queue[n];
    const { at, far } = seen.get(key(i, j))!;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (seen.has(key(i + di, j + dj))) continue;
      const next = { x: from.x + (i + di) * STEP, z: from.z + (j + dj) * STEP };
      const got = free(next) ? move(at, next.x - at.x, next.z - at.z) : at;
      if (Math.hypot(got.x - next.x, got.z - next.z) > 0.02) continue;
      seen.set(key(i + di, j + dj), { at: next, far: far + STEP });
      queue.push([i + di, j + dj]);
    }
  }
  return seen;
}
const facing = (at: Spot, to: Spot) => Math.atan2(at.x - to.x, at.z - to.z);

describe("вещи в зале", () => {
  let hall: Spot[] = [];
  beforeAll(() => {
    openPart("corridor");
    hall = [...paths(WALK_START).values()].map((p) => p.at);
  });
  afterAll(() => resetWalk());

  it("до каждой вещи можно дойти и дотянуться", () => {
    const things = thingsFor("2026-12-26");
    for (const t of things) {
      const places = hall.filter((at) => sight(t, at, 0).far < t.reach && thingAhead(things, at, facing(at, t), () => true)?.id === t.id);
      expect(places.length, t.id).toBeGreaterThan(12);
    }
  });
  it("варежка каждый день лежит там, куда можно подойти", () => {
    for (const s of LOST_SPOTS) expect(hall.filter((at) => sight(s, at, 0).far < 1.1).length, `${s.x} ${s.z}`).toBeGreaterThan(8);
    expect(new Set(Array.from({ length: 60 }, (_, i) => JSON.stringify(lostSpot(`day${i}`)))).size).toBe(LOST_SPOTS.length);
  });
  it("бубенцы собираются бегом меньше чем за половину времени", () => {
    let [at, far]: [Spot, number] = [WALK_START, 0];
    for (const b of RACE.bells) {
      const near = [...paths(at).values()].filter((p) => Math.hypot(p.at.x - b.x, p.at.z - b.z) < RACE.reach).sort((p, q) => p.far - q.far)[0];
      expect(near, `${b.x} ${b.z}`).toBeTruthy();
      far += near.far;
      at = near.at;
    }
    expect(far / WALK.run).toBeLessThan(RACE.seconds / 2);
  });
  it("в зеркало можно посмотреть", () => {
    expect(hall.some((at) => sight(MIRROR, at, facing(at, MIRROR)).far < 1.5)).toBe(true);
  });
  it("вещь за спиной не предлагается, спрятанная тоже", () => {
    const things = thingsFor("2026-12-26");
    const piano = things.find((t) => t.id === "piano")!;
    const at = hall.filter((p) => sight(piano, p, 0).far < 1)[0];
    expect(thingAhead(things, at, facing(at, piano), () => true)?.id).toBe("piano");
    expect(thingAhead(things, at, facing(at, piano) + Math.PI, (id) => id === "piano")).toBeNull();
    expect(thingAhead(things, at, facing(at, piano), () => false)).toBeNull();
  });
  it("части звезды и подарки", () => {
    expect(thingsFor("x").filter((t) => isPart(t.id)).map((t) => t.id)).toEqual([...STAR_PARTS]);
    expect(nextGift(new Set())).toBe("gift1");
    expect(nextGift(new Set(["gift1", "gift2", "gift3", "gift4"]))).toBe("gift5");
    expect(nextGift(new Set(["gift1", "gift2", "gift3", "gift4", "gift5"]))).toBeNull();
  });
});
