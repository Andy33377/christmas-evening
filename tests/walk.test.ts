import { afterEach, describe, expect, it } from "vitest";
import { SEATS, TABLES } from "@/lib/hall-layout";
import { BRETHREN, CORRIDOR, LAMPS, SWITCHES, TITHE, toWorld } from "@/lib/venue";
import { atSwitches, atTithe, ceilingAt, chairAhead, clearance, floorAt, free, move, openCorridor, sitting, turn, WALK, WALK_START, type Spot } from "@/lib/walk";

const STEP = 0.1;
/** Все точки, куда можно дойти от начала прогулки */
function reachable() {
  const key = (p: Spot) => `${Math.round(p.x / STEP)}:${Math.round(p.z / STEP)}`;
  const seen = new Map([[key(WALK_START), WALK_START]]);
  const queue = [WALK_START];
  while (queue.length) {
    const p = queue.pop()!;
    for (const [dx, dz] of [[STEP, 0], [-STEP, 0], [0, STEP], [0, -STEP]]) {
      const q = { x: p.x + dx, z: p.z + dz };
      if (seen.has(key(q)) || !free(q) || Math.abs(floorAt(q) - floorAt(p)) > 0.25) continue;
      seen.set(key(q), q);
      queue.push(q);
    }
  }
  return [...seen.values()];
}

describe("прогулка по залу", () => {
  afterEach(() => openCorridor(false));
  it("в братскую можно зайти через открытую дверь, но не сквозь стену", () => {
    const steps = (from: Spot, dx: number, dz: number, count: number) => Array.from({ length: count }).reduce<Spot>((at) => move(at, dx, dz, 0), from);
    const door = SWITCHES.z - BRETHREN.door.back;
    const inside = steps({ x: 4.9, z: door }, 0.05, 0, 40);
    expect(inside.x).toBeGreaterThan(6.2); // прошёл в дверь
    expect(inside.x).toBeLessThan(6.7); // дальше стол
    expect(steps({ x: 6.2, z: 5.4 }, 0, 0.02, 30).z).toBeLessThan(5.9); // стена с окнами
  });
  it("человек ходит с человеческой скоростью", () => {
    expect(WALK.speed).toBeGreaterThan(1);
    expect(WALK.speed).toBeLessThanOrEqual(1.5);
    expect(WALK.run).toBeLessThanOrEqual(2.5);
  });
  it("начинается на свободном месте", () => expect(free(WALK_START)).toBe(true));

  it("камера за спиной не уходит за стену, но над столами ей ничто не мешает", () => {
    expect(clearance(WALK_START, 0, 1, 2.5)).toBeGreaterThan(2);
    const corner = reachable().reduce((a, b) => (b.z > a.z ? b : a));
    expect(clearance(corner, 0, 1, 2.5)).toBeLessThan(0.5);
  });

  it("палец вправо — смотрим вправо, влево — влево, вниз — вниз", () => {
    const from = { yaw: 0, pitch: 0 }; // к сцене; yaw растёт влево
    expect(turn(from, 100, 0, 1.45).yaw).toBeLessThan(0);
    expect(turn(from, -100, 0, 1.45).yaw).toBeGreaterThan(0);
    expect(turn(from, 0, 100, 1.45).pitch).toBeLessThan(0);
    expect(turn(from, 0, -9999, 1.45).pitch).toBe(1.45);
  });

  it("к выключателям можно подойти, издалека и спиной они не работают", () => {
    const near = reachable().filter((p) => atSwitches(p, Math.atan2(p.x - SWITCHES.x, p.z - SWITCHES.z)));
    expect(near.length).toBeGreaterThan(10);
    const p = near[0];
    expect(atSwitches(p, Math.atan2(p.x - SWITCHES.x, p.z - SWITCHES.z) + Math.PI)).toBe(false);
    expect(atSwitches(WALK_START, Math.PI)).toBe(false);
    expect(LAMPS.groups).toHaveLength(3);
  });

  it("к ящику для десятины можно подойти, сквозь него не пройти, дверь в коридор он не загораживает", () => {
    const near = reachable().filter((p) => atTithe(p, Math.atan2(p.x - TITHE.x, p.z - TITHE.z)));
    expect(near.length).toBeGreaterThan(10);
    expect(free(TITHE)).toBe(false);
    // откуда бы ни подошёл, рука достаёт до щели (0,83 м — ARM с запасом в hall-3d.tsx)
    const stuck = near.filter((from) => {
      let p = from;
      for (let i = 0; i < 60; i++) p = move(p, (TITHE.x - p.x) * 0.05, (TITHE.z - p.z) * 0.05);
      return Math.hypot(TITHE.x - p.x, TITHE.z - p.z) > 0.83;
    });
    expect(stuck).toEqual([]);
    expect(atTithe(near[0], Math.atan2(near[0].x - TITHE.x, near[0].z - TITHE.z) + Math.PI)).toBe(false);
    openCorridor(true);
    expect(reachable().some((p) => p.z > TITHE.z + 1.5)).toBe(true);
    // стоит справа от двери, если смотреть из зала (там x меньше)
    const doorEdge = CORRIDOR.door.x - CORRIDOR.door.w / 2;
    expect(doorEdge - (TITHE.x + TITHE.w / 2)).toBeGreaterThan(0.2);
  });

  it("сквозь столы, стулья и стены не пройти", () => {
    for (const t of TABLES) expect(free(toWorld(t.x, t.y))).toBe(false);
    for (const s of SEATS) expect(free(toWorld(s.x, s.y))).toBe(false);
    let p: Spot = WALK_START;
    for (let i = 0; i < 400; i++) {
      p = move(p, Math.sin(i * 1.7) * 0.6, Math.cos(i * 2.3) * 0.6);
      expect(free(p)).toBe(true);
    }
  });

  it("можно подойти к каждому столу и подняться на сцену", () => {
    const all = reachable();
    for (const t of TABLES) {
      const c = toWorld(t.x, t.y);
      expect(Math.min(...all.map((p) => Math.hypot(p.x - c.x, p.z - c.z))), `стол ${t.number}`).toBeLessThan(2);
    }
    expect(all.some((p) => floorAt(p) === 0.4)).toBe(true);
  });

  it("сбоку на сцену попадают только прыжком, а спуститься можно просто шагнув", () => {
    const [below, above] = [{ x: 4.8, z: -2 }, { x: 4.8, z: -2.7 }];
    expect([free(below), free(above), floorAt(below), floorAt(above)]).toEqual([true, true, 0, 0.4]);
    expect(floorAt(move(below, 0, above.z - below.z))).toBe(0);
    expect(floorAt(move(below, 0, above.z - below.z, 0.3))).toBe(0.4);
    expect(floorAt(move(above, 0, below.z - above.z))).toBe(0);
  });

  it("сесть можно на свободный стул перед собой, но не за спиной и не на занятый", () => {
    const near = reachable().find((p) => chairAhead(p, 0, () => true))!;
    const chair = chairAhead(near, 0, () => true)!;
    expect(chair.z).toBeLessThan(near.z);
    expect(chairAhead(near, 0, (id) => id !== chair.id)?.id).not.toBe(chair.id);
    expect(chairAhead(near, Math.PI, () => true)?.id).not.toBe(chair.id);
    // к столам у стены вплотную не пройти, к остальным стульям — можно
    const all = reachable();
    const open = SEATS.filter((s) => {
      const c = toWorld(s.x, s.y);
      return all.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 1.2 && chairAhead(p, Math.atan2(p.x - c.x, p.z - c.z), (id) => id === s.id));
    });
    expect(open.length).toBeGreaterThan(SEATS.length * 0.9);
  });

  it("стул отодвигается, человек обходит его и садится; встать — то же самое в обратную сторону", () => {
    const at = reachable().find((p) => chairAhead(p, 0, () => true))!;
    const chair = chairAhead(at, 0, () => true)!;
    const start = sitting(at, chair, 0);
    expect(start).toMatchObject({ x: at.x, z: at.z, out: 0, sit: 0 });
    const end = sitting(at, chair, 1);
    expect([end.x - chair.x, end.z - chair.z, end.out, end.sit].map((n) => Math.abs(Math.round(n * 100)))).toEqual([0, 0, 0, 100]);
    expect(sitting(at, chair, 0.45).out).toBeGreaterThan(0.4);
    let last = start;
    for (let k = 0.01; k <= 1; k += 0.01) {
      const now = sitting(at, chair, k);
      expect(Math.hypot(now.x - last.x, now.z - last.z), "без скачков").toBeLessThan(0.08);
      last = now;
    }
  });

  it("в коридор можно выйти, только когда его модель загружена", () => {
    const back = 7.5;
    expect(Math.max(...reachable().map((p) => p.z))).toBeLessThan(back);
    openCorridor(true);
    const all = reachable();
    const z0 = back + CORRIDOR.wall;
    const mirror = { x: CORRIDOR.x1, z: z0 + CORRIDOR.mirror.z };
    expect(Math.min(...all.map((p) => Math.hypot(p.x - mirror.x, p.z - mirror.z))), "к зеркалу можно подойти").toBeLessThan(1);
    expect(Math.max(...all.map((p) => p.z)), "можно пройти под аркой").toBeGreaterThan(z0 + CORRIDOR.length + 1.5);
    for (const p of all) {
      if (p.z <= back) continue;
      expect(p.x).toBeGreaterThan(CORRIDOR.x0);
      expect(p.x).toBeLessThan(CORRIDOR.x1);
      expect(ceilingAt(p)).toBeLessThan(CORRIDOR.height);
    }
  });
});
