import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_SIDES, HALL, PILLARS, ROOMS, SIZES, STAGE, rotatePoint, SEATS, TABLES, TOTAL_SEATS, isKnownSeatId } from "@/lib/hall-layout";
import { layoutHash } from "@/lib/venue";

type Box = { x1: number; y1: number; x2: number; y2: number };
/** Описанный прямоугольник повёрнутого прямоугольника (для 0°/90° — точный) */
function bbox(cx: number, cy: number, w: number, h: number, deg: number): Box {
  const pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => rotatePoint(x, y, deg));
  const xs = pts.map((p) => cx + p.dx), ys = pts.map((p) => cy + p.dy);
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}
const overlap = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;
const rectBox = (r: { x: number; y: number; width: number; height: number }): Box => ({ x1: r.x, y1: r.y, x2: r.x + r.width, y2: r.y + r.height });

describe("hall layout", () => {
  it("модель зала запечена под текущую расстановку (иначе: npm run venue:build)", () => {
    const baked = JSON.parse(readFileSync("assets/venue/venue-layout.json", "utf8"));
    expect(baked.hash).toBe(layoutHash());
    const glb = readFileSync("public/models/venue.glb");
    expect(glb.includes(`"layout":"${layoutHash()}"`)).toBe(true);
    expect(glb.length).toBeLessThan(5_000_000);
  });

  it("у персонажей есть формы кистей: сложенные ладони, указательный палец, хват и закрытые глаза, и место для кольца (иначе: npm run people:hands)", () => {
    for (const hero of ["a", "b", "c", "d", "e", "f"]) {
      const glb = readFileSync(`public/models/${hero < "c" ? "person" : "walk"}_${hero}.glb`);
      const model = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()) as { meshes: { name: string; extras?: { targetNames?: string[]; palm?: number; tip?: number[]; ring?: { at: number[][]; r: number } }; primitives: { targets?: unknown[] }[] }[] };
      const walk = model.meshes.find((m) => m.name === `walk_${hero}`)!;
      expect(walk.extras?.targetNames).toEqual(["palm", "point", "lids", "grip"]);
      expect(walk.extras?.palm).toBeGreaterThan(0.02);
      expect(walk.extras?.tip).toHaveLength(3);
      expect(walk.extras?.ring?.at).toHaveLength(4);
      expect(walk.extras?.ring?.r).toBeLessThan(0.012); // толщина пальца, а не ладони
      expect(walk.primitives.some((p) => p.targets?.length === 4)).toBe(true);
    }
  });

  it("у хвои, украшений и дерева есть развёртка: без неё листья прозрачные и ёлки пропадают", () => {
    const glb = readFileSync("public/models/venue.glb");
    const model = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()) as { nodes: { name?: string; mesh?: number }[]; meshes: { primitives: { attributes: Record<string, number> }[] }[] };
    for (const name of ["FOLIAGE", "FOLIAGE_TOP", "DECOR", "WOOD"]) {
      const mesh = model.meshes[model.nodes.find((n) => n.name === name)!.mesh!];
      for (const p of mesh.primitives) expect(Object.keys(p.attributes), name).toContain("TEXCOORD_0");
    }
  });

  it("has 13 tables and 156 seats", () => {
    expect(TABLES).toHaveLength(13);
    expect(TOTAL_SEATS).toBe(156);
    expect(PILLARS).toHaveLength(4);
  });

  it("gives every seat a unique id and table numbers are unique", () => {
    expect(new Set(SEATS.map((s) => s.id)).size).toBe(156);
    expect(new Set(TABLES.map((t) => t.number)).size).toBe(TABLES.length);
  });

  it("numbers seats clockwise from the top-left chair, relative to the rotated table", () => {
    for (const t of TABLES) {
      const sides = t.seats ?? DEFAULT_SIDES;
      const seats = SEATS.filter((s) => s.tableNumber === t.number).sort((a, b) => a.seatNumber - b.seatNumber);
      expect(seats).toHaveLength(sides.reduce((a, b) => a + b, 0));
      // перевести стулья в систему координат стола (снять поворот)
      const local = seats.map((s) => rotatePoint(s.x - t.x, s.y - t.y, -t.rotation));
      let i = 0;
      const take = (n: number) => local.slice(i, (i += n));
      const [top, right, bottom, left] = sides.map((n) => take(n));
      for (const p of top) expect(p.dy).toBeLessThan(0);
      for (const p of right) expect(p.dx).toBeGreaterThan(0);
      for (const p of bottom) expect(p.dy).toBeGreaterThan(0);
      for (const p of left) expect(p.dx).toBeLessThan(0);
      const increasing = (xs: number[]) => xs.every((v, k) => k === 0 || v > xs[k - 1]);
      expect(increasing(top.map((p) => p.dx))).toBe(true); // слева направо
      expect(increasing(right.map((p) => p.dy))).toBe(true); // сверху вниз
      expect(increasing(bottom.map((p) => -p.dx))).toBe(true); // справа налево
      expect(increasing(left.map((p) => -p.dy))).toBe(true); // снизу вверх
    }
  });

  it("matches the real hall: 16.74 × 15 m, stage, pillars and rooms", () => {
    expect(HALL).toEqual({ width: 1674, height: 1500 });
    expect(STAGE.width).toBe(1040);
    expect(STAGE.height).toBe(520);
    expect(STAGE.x).toBe((HALL.width - STAGE.width) / 2); // по центру
    const [fl, fr, bl, br] = PILLARS;
    expect(fl.x - STAGE.x).toBe(260); // 2,60 м от края сцены до внешней стороны колонны
    expect(STAGE.x + STAGE.width - (fr.x + fr.size)).toBe(260);
    expect(fr.x - (fl.x + fl.size)).toBe(448); // ≈ 4,49 м между колоннами
    expect(HALL.height - (bl.y + bl.size)).toBe(468); // 4,68 м от задней стены
    expect(br.y).toBe(bl.y);
    const [op, mom] = ROOMS;
    expect(mom.x - (op.x + op.width)).toBe(150); // 1,5 м между комнатами
    expect(mom.x + mom.width).toBe(HALL.width);
    expect(op.y + op.height).toBe(HALL.height);
  });

  it("keeps every table and chair inside the hall, off the stage, pillars and rooms", () => {
    const obstacles = [rectBox(STAGE), ...PILLARS.map((p) => rectBox({ x: p.x, y: p.y, width: p.size, height: p.size })), ...ROOMS.map(rectBox)];
    const shapes = [
      ...TABLES.map((t) => ({ name: `table ${t.number}`, box: bbox(t.x, t.y, SIZES.table.w, SIZES.table.h, t.rotation) })),
      ...SEATS.map((s) => ({ name: s.id, box: bbox(s.x, s.y, s.width, s.height, s.rotation) })),
    ];
    for (const { name, box } of shapes) {
      expect(box.x1, name).toBeGreaterThanOrEqual(0);
      expect(box.y1, name).toBeGreaterThanOrEqual(0);
      expect(box.x2, name).toBeLessThanOrEqual(HALL.width);
      expect(box.y2, name).toBeLessThanOrEqual(HALL.height);
      for (const o of obstacles) expect(overlap(box, o), `${name} hits an obstacle`).toBe(false);
    }
  });

  it("does not let any two chairs overlap on the map", () => {
    for (const a of SEATS)
      for (const b of SEATS) {
        if (a.id >= b.id) continue;
        expect(overlap(bbox(a.x, a.y, a.width, a.height, a.rotation), bbox(b.x, b.y, b.width, b.height, b.rotation)), `${a.id} vs ${b.id}`).toBe(false);
      }
  });

  it("validates seat ids", () => {
    expect(isKnownSeatId("T06-S05")).toBe(true);
    expect(isKnownSeatId("T14-S01")).toBe(false);
    expect(isKnownSeatId("'; DROP TABLE")).toBe(false);
  });
});
