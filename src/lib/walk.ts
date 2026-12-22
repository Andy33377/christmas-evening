import { HALL, PILLARS, ROOMS, SEATS, SIZES, STAGE, TABLES } from "./hall-layout";
import { CORRIDOR, toWorld, VENUE } from "./venue";

/**
 * Прогулка по залу и коридору от первого лица: где можно пройти и на какой высоте пол.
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

// --- коридор за задней стеной (размеры — CORRIDOR в venue.ts, мебель — как в build_corridor.py) ---
const { door, arch, lobby } = CORRIDOR;
const Z0 = D + CORRIDOR.wall;
const Z1 = Z0 + CORRIDOR.length;
const Z2 = Z1 + arch.wall;
type Zone = { x0: number; x1: number; z0: number; z1: number };
const HALL_ZONE: Zone = { x0: -W, x1: W, z0: -D, z1: D };
const span = (w: number) => ({ x0: door.x - w / 2, x1: door.x + w / 2 });
/** Проёмы заходят в соседние помещения с запасом: порог не мешает пройти */
const CORRIDOR_ZONES: Zone[] = [
  { ...span(door.w), z0: D - 1, z1: Z0 + 1 },
  { x0: CORRIDOR.x0, x1: CORRIDOR.x1, z0: Z0, z1: Z1 },
  { ...span(arch.w), z0: Z1 - 1, z1: Z2 + 1 },
  { x0: lobby.x0, x1: lobby.x1, z0: Z2, z1: Z2 + lobby.length },
];
const CORRIDOR_BLOCKS: Block[] = [
  block(door.x - door.w / 2 - 0.08, Z0 + 0.34, 0.12, 0.64), // открытые створки
  block(door.x + door.w / 2 + 0.08, Z0 + 0.34, 0.12, 0.64),
  block(CORRIDOR.x0 + 0.52, Z0 + 0.12, 1.04, 0.24), // угловые вешалки
  block(CORRIDOR.x0 + 0.12, Z0 + 0.58, 0.24, 1.16),
  block(CORRIDOR.x0 + 0.4, Z1 - 0.12, 0.8, 0.24),
  block(CORRIDOR.x0 + 0.12, Z1 - 0.52, 0.24, 1.04),
  block(CORRIDOR.x1 - 0.3, Z0 + 1.875, 0.6, 1.4), // скамья
  block(CORRIDOR.x1 - 0.3, Z0 + 2.98, 0.6, 0.45), // пальма
  block(CORRIDOR.x1 - 0.08, Z0 + CORRIDOR.mirror.z, 0.16, CORRIDOR.mirror.w + 0.3), // зеркало
  block(CORRIDOR.x1 - 0.22, Z0 + 5.05, 0.44, 0.5),
  block(CORRIDOR.x1 - 0.2, Z0 + 5.72, 0.4, 0.34),
];
/** Коридор открыт, только когда загрузилась его модель */
let open = false;
export const openCorridor = (yes: boolean) => void (open = yes);
const zones = () => (open ? [HALL_ZONE, ...CORRIDOR_ZONES] : [HALL_ZONE]);
const within = ({ x, z }: Spot, gap: number) => zones().some((q) => x >= q.x0 + gap && x <= q.x1 - gap && z >= q.z0 + gap && z <= q.z1 - gap);

const BLOCKS: Block[] = [
  ...TABLES.map((t) => ({ t, p: toWorld(t.x, t.y) })).map(({ t, p }) => block(p.x, p.z, SIZES.table.w / 100, SIZES.table.h / 100, t.rotation)),
  ...SEATS.map((s) => ({ s, p: toWorld(s.x, s.y) })).map(({ s, p }) => block(p.x, p.z, s.width / 100, s.height / 100, s.rotation)),
  ...PILLARS.map((p) => toWorld(p.x + p.size / 2, p.y + p.size / 2)).map((p) => block(p.x, p.z, 0.44, 0.44)),
  ...ROOMS.map((r) => ({ r, p: toWorld(r.x + r.width / 2, r.y + r.height / 2) })).map(({ r, p }) => block(p.x, p.z, r.width / 100, r.height / 100)),
  // на сцене: верхняя ступень со снегом и ёлками, рояль с банкеткой, стол с книгами, кафедра, мониторы (как в build_venue.py)
  block(stage.x, back + upperD / 2 + 0.15, upperW + 0.5, upperD + 0.3),
  block(stage.x - 3.85, stage.z + 0.65, 1.5, 2.3),
  block(stage.x + 2.9, stage.z + 1.25, 0.42, 0.42),
  block(stage.x + 4.35, stage.z + 0.3, 1.1, 1.3),
  block(stage.x, front - 0.42, 0.66, 0.42),
  ...[-4.3, -1.75, 1.75, 4.1].map((x) => block(stage.x + x, front - 0.43, 0.6, 0.42)),
];

const ALL_BLOCKS = [...BLOCKS, ...CORRIDOR_BLOCKS];

/** Насколько высоко может подняться камера: в дверях и под аркой ниже, чем в зале */
export function ceilingAt({ z }: Spot): number {
  if (z <= D) return VENUE.wallHeight - 0.25;
  if (z < Z0) return door.h - 0.15;
  if (z < Z1) return CORRIDOR.height - 0.2;
  return z < Z2 ? arch.h - 0.25 : CORRIDOR.height - 0.45;
}

/** Высота пола: зал, ступенька перед сценой, сцена */
export function floorAt({ x, z }: Spot): number {
  const dx = Math.abs(x - stage.x);
  if (dx <= stage.hw && z <= front) return VENUE.stageHeight;
  if (dx <= 2.8 && z <= front + 0.34) return VENUE.stageHeight / 2;
  return 0;
}

export function free({ x, z }: Spot): boolean {
  const r = WALK.radius;
  if (!within({ x, z }, r)) return false;
  return (open ? ALL_BLOCKS : BLOCKS).every((b) => {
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
  // пульт низкий, камера смотрит поверх него
  ...ROOMS.filter((r) => !r.open).map((r) => ({ r, p: toWorld(r.x + r.width / 2, r.y + r.height / 2) })).map(({ r, p }) => block(p.x, p.z, r.width / 100, r.height / 100)),
  block(stage.x, back + upperD / 2, upperW, upperD),
  block(stage.x - 3.85, stage.z + 0.65, 1.5, 2.3),
];

/** Сколько метров по направлению (dx, dz — единичный вектор) свободно для камеры за спиной, не больше max */
export function clearance({ x, z }: Spot, dx: number, dz: number, max: number): number {
  const gap = 0.16;
  for (let d = 0.1; d <= max; d += 0.06) {
    const [px, pz] = [x + dx * d, z + dz * d];
    if (!within({ x: px, z: pz }, gap) || TALL.some((b) => Math.abs(px - b.x) < b.hw + gap && Math.abs(pz - b.z) < b.hd + gap)) return Math.max(0, d - 0.06);
  }
  return max;
}

/** Откуда начинается прогулка: проход между столами, лицом к сцене; за спиной хватает места для камеры */
export const WALK_START: Spot = { x: 1.6, z: 1.8 };
