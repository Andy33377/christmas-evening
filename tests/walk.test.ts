import { afterEach, describe, expect, it } from "vitest";
import { SEATS, TABLES } from "@/lib/hall-layout";
import { CORRIDOR, toWorld } from "@/lib/venue";
import { ceilingAt, clearance, floorAt, free, move, openCorridor, WALK_START, type Spot } from "@/lib/walk";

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
  it("начинается на свободном месте", () => expect(free(WALK_START)).toBe(true));

  it("камера за спиной не уходит за стену, но над столами ей ничто не мешает", () => {
    expect(clearance(WALK_START, 0, 1, 2.5)).toBeGreaterThan(2);
    const corner = reachable().reduce((a, b) => (b.z > a.z ? b : a));
    expect(clearance(corner, 0, 1, 2.5)).toBeLessThan(0.5);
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
