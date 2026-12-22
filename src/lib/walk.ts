import { HALL, PILLARS, ROOMS, SEATS, SIZES, STAGE, TABLES } from "./hall-layout";
import { toWorld, VENUE } from "./venue";

/**
 * Прогулка по залу от первого лица: где можно пройти и на какой высоте пол.
 * Человек — круг радиуса RADIUS, препятствия — повёрнутые прямоугольники. Всё в метрах сцены (см. venue.ts).
 */
type Block = { x: number; z: number; hw: number; hd: number; cos: number; sin: number };
export type Spot = { x: number; z: number };

/** Персонажи на выбор: человек решает сам, по данным гостя ничего не угадывается */
export const HEROES = ["a", "b"] as const;
export type Hero = (typeof HEROES)[number];

export const WALK = { eye: 1.65, speed: 2.1, run: 3.6, radius: 0.2, climb: 0.25 };

const W = HALL.width / 200;
const D = HALL.height / 200;
const block = (x: number, z: number, w: number, d: number, deg = 0): Block => {
  const a = (deg * Math.PI) / 180;
  return { x, z, hw: w / 2, hd: d / 2, cos: Math.cos(a), sin: Math.sin(a) };
};

const stage = { ...toWorld(STAGE.x + STAGE.width / 2, STAGE.y + STAGE.height / 2), hw: STAGE.width / 200, hd: STAGE.height / 200 };
const front = stage.z + stage.hd;
const back = stage.z - stage.hd;
const { width: upperW, depth: upperD } = VENUE.stageUpper;

const BLOCKS: Block[] = [
  ...TABLES.map((t) => ({ t, p: toWorld(t.x, t.y) })).map(({ t, p }) => block(p.x, p.z, SIZES.table.w / 100, SIZES.table.h / 100, t.rotation)),
  ...SEATS.map((s) => ({ s, p: toWorld(s.x, s.y) })).map(({ s, p }) => block(p.x, p.z, s.width / 100, s.height / 100, s.rotation)),
  ...PILLARS.map((p) => toWorld(p.x + p.size / 2, p.y + p.size / 2)).map((p) => block(p.x, p.z, 0.44, 0.44)),
  ...ROOMS.map((r) => ({ r, p: toWorld(r.x + r.width / 2, r.y + r.height / 2) })).map(({ r, p }) => block(p.x, p.z, r.width / 100, r.height / 100)),
  // на сцене: верхняя ступень со снегом и ёлками, рояль с банкеткой, стол с книгами, кафедра, мониторы (как в build_venue.py)
  block(stage.x, back + upperD / 2, upperW, upperD),
  block(stage.x - 3.85, stage.z + 0.65, 1.5, 2.3),
  block(stage.x + 4.35, stage.z + 0.3, 1.1, 1.3),
  block(stage.x, front - 0.42, 0.66, 0.42),
  ...[-4.3, -1.75, 1.75, 4.1].map((x) => block(stage.x + x, front - 0.43, 0.6, 0.42)),
];

/** Высота пола: зал, ступенька перед сценой, сцена */
export function floorAt({ x, z }: Spot): number {
  const dx = Math.abs(x - stage.x);
  if (dx <= stage.hw && z <= front) return VENUE.stageHeight;
  if (dx <= 2.8 && z <= front + 0.34) return VENUE.stageHeight / 2;
  return 0;
}

export function free({ x, z }: Spot): boolean {
  const r = WALK.radius;
  if (Math.abs(x) > W - r || Math.abs(z) > D - r) return false;
  return BLOCKS.every((b) => {
    const [dx, dz] = [x - b.x, z - b.z];
    const ox = Math.max(0, Math.abs(dx * b.cos + dz * b.sin) - b.hw);
    const oz = Math.max(0, Math.abs(dz * b.cos - dx * b.sin) - b.hd);
    return ox * ox + oz * oz >= r * r;
  });
}

const passable = (from: Spot, to: Spot) => free(to) && Math.abs(floorAt(to) - floorAt(from)) <= WALK.climb;

/** Шаг с обходом: если прямо не пройти, человек скользит вдоль препятствия. */
export function move(from: Spot, dx: number, dz: number): Spot {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.05));
  let at = from;
  for (let i = 0; i < steps; i++) {
    const [sx, sz] = [dx / steps, dz / steps];
    const next = [0, 0.5, -0.5, 1, -1, 1.35, -1.35]
      .map((a) => ({ x: at.x + (sx * Math.cos(a) - sz * Math.sin(a)) * Math.cos(a), z: at.z + (sx * Math.sin(a) + sz * Math.cos(a)) * Math.cos(a) }))
      .find((p) => passable(at, p));
    if (!next) break;
    at = next;
  }
  return at;
}

/** Высокие препятствия: сквозь них камера не смотрит. Столы и стулья ниже её, ими она не ограничена */
const TALL: Block[] = [
  ...PILLARS.map((p) => toWorld(p.x + p.size / 2, p.y + p.size / 2)).map((p) => block(p.x, p.z, 0.5, 0.5)),
  ...ROOMS.map((r) => ({ r, p: toWorld(r.x + r.width / 2, r.y + r.height / 2) })).map(({ r, p }) => block(p.x, p.z, r.width / 100, r.height / 100)),
  block(stage.x, back + upperD / 2, upperW, upperD),
  block(stage.x - 3.85, stage.z + 0.65, 1.5, 2.3),
];

/** Сколько метров по направлению (dx, dz — единичный вектор) свободно для камеры за спиной, не больше max */
export function clearance({ x, z }: Spot, dx: number, dz: number, max: number): number {
  const gap = 0.16;
  for (let d = 0.1; d <= max; d += 0.06) {
    const [px, pz] = [x + dx * d, z + dz * d];
    if (Math.abs(px) > W - gap || Math.abs(pz) > D - gap || TALL.some((b) => Math.abs(px - b.x) < b.hw + gap && Math.abs(pz - b.z) < b.hd + gap)) return Math.max(0, d - 0.06);
  }
  return max;
}

/** Откуда начинается прогулка: проход между столами, лицом к сцене; за спиной хватает места для камеры */
export const WALK_START: Spot = { x: 1.6, z: 1.8 };
