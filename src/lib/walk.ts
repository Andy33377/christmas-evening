import { CITY, HOUSES } from "./city";
import { HALL, PILLARS, ROW_SEATS, SEATS, STAGE } from "./hall-layout";
import { LINKS, PARTS, PLACES, PLANS, type Box, type Link, type Part, type Room } from "./rooms";
import { solidAt } from "./solid";
import { CORRIDOR, REGISTER, SWITCHES, TITHE, toWorld, VENUE } from "./venue";

/**
 * Прогулка по церкви от первого лица: где можно пройти, на какой высоте пол, где двери, выключатели и стулья.
 * Человек — круг радиуса WALK.radius, препятствия — повёрнутые прямоугольники. Всё в метрах сцены (см. venue.ts).
 * Этажи различает feet — высота ступней: пол зала 0, внизу около −3 м.
 */
type Block = { x: number; z: number; hw: number; hd: number; cos: number; sin: number; /** пол, на котором стоит препятствие */ y: number; tall: boolean; part: Part };
export type Spot = { x: number; z: number };

/** Рост глаз стоя, пригнувшись и сидя; скорости, м/с: спокойный шаг, лёгкий бег, крадучись; climb — ступенька без прыжка; прыжок около 60 см */
export const WALK = { eye: 1.65, low: 1.15, seated: 1.2, speed: 1.3, run: 2.3, sneak: 0.7, radius: 0.2, climb: 0.25, jump: 3.6, gravity: 11 };

const W = HALL.width / 200;
const D = HALL.height / 200;
const block = (x: number, z: number, w: number, d: number, deg = 0, y = 0, part: Part = "hall", tall = false): Block => {
  const a = (deg * Math.PI) / 180;
  return { x, z, hw: w / 2, hd: d / 2, cos: Math.cos(a), sin: Math.sin(a), y, tall, part };
};

const stage = { ...toWorld(STAGE.x + STAGE.width / 2, STAGE.y + STAGE.height / 2), hw: STAGE.width / 200, hd: STAGE.height / 200 };
const front = stage.z + stage.hd;
const back = stage.z - stage.hd;
const { width: upperW, depth: upperD } = VENUE.stageUpper;

// --- где можно ходить ---
const { door, arch, lobby } = CORRIDOR;
const Z0 = D + CORRIDOR.wall;
const Z1 = Z0 + CORRIDOR.length;
const Z2 = Z1 + arch.wall;
/** solid — настоящий пол комнаты; у проёмов и лестниц пол задают отдельные полосы */
type Zone = Box & { y0: number; y1: number; c: number; solid: boolean; part: Part };
const span = (w: number) => ({ x0: door.x - w / 2, x1: door.x + w / 2 });
const flat = { y0: 0, y1: 0, solid: true };
const inBox = (b: Box, { x, z }: Spot, gap = 0) => x >= b.x0 + gap && x <= b.x1 - gap && z >= b.z0 + gap && z <= b.z1 - gap;
export const ZONES: Zone[] = [
  { x0: -W, x1: W, z0: -D, z1: D, y0: 0, y1: 0.62, c: VENUE.wallHeight, solid: true, part: "hall" },
  // коридор: проёмы заходят в соседние помещения с запасом, порог не мешает пройти
  { ...span(door.w), z0: D - 1, z1: Z0 + 1, ...flat, c: door.h, part: "corridor" },
  { x0: CORRIDOR.x0, x1: CORRIDOR.x1, z0: Z0, z1: Z1, ...flat, c: CORRIDOR.height, part: "corridor" },
  { ...span(arch.w), z0: Z1 - 1, z1: Z2 + 1, ...flat, c: arch.h, part: "corridor" },
  { x0: lobby.x0, x1: lobby.x1, z0: Z2, z1: Z2 + lobby.length, ...flat, c: CORRIDOR.height - 0.2, part: "corridor" },
  ...PARTS.flatMap((part) => PLANS[part].zones.map((q) => ({ ...q, part, solid: PLANS[part].rooms.some((r) => inBox(q, { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 })) }))),
];
const FLOORS = PARTS.flatMap((part) => PLANS[part].floors.map((q) => ({ ...q, part })));

/** Церковь и двор, без города за ними: персонажи ищут дорогу только здесь, иначе перебирали бы два километра */
export const atChurch = (p: Spot) => roomsAt(p).some((q) => inBox(q, p, -0.2));
/** Части церкви, чьи модели уже загружены: в остальные не войти. Зал открыт всегда */
const opened = new Set<Part>(["hall"]);
export const openPart = (part: Part) => void opened.add(part);
export const isOpen = (part: Part) => opened.has(part);
/** Зона этажа, на котором человек стоит */
const here = (q: Zone, feet: number) => opened.has(q.part) && feet > q.y0 - 0.6 && feet < q.y1 + 1.2;
/** Клетка в метр. По клеткам разложены полы и препятствия: рядом с человеком их единицы, а во всей церкви — сотни */
const cell = (x: number, z: number) => Math.floor(x) * 1000 + Math.floor(z);
/** edge — на сколько метров за край прямоугольника о нём ещё спрашивают */
function sorted<T extends Box>(boxes: readonly T[], edge: number): (p: Spot) => readonly T[] {
  const cells = new Map<number, T[]>();
  for (const b of boxes)
    for (let i = Math.floor(b.x0 - edge); i <= Math.floor(b.x1 + edge); i++)
      for (let j = Math.floor(b.z0 - edge); j <= Math.floor(b.z1 + edge); j++) {
        const k = i * 1000 + j;
        const list = cells.get(k);
        if (list) list.push(b);
        else cells.set(k, [b]);
      }
  const none: T[] = [];
  return ({ x, z }) => cells.get(cell(x, z)) ?? none;
}
// город за двором: ровная земля до края карты. Прямоугольники огромные, поэтому лежат отдельно от клеток
const R = CITY.reach;
const out = { y0: -0.4, y1: -0.4, c: 8.6, solid: false, part: "yard" as Part };
const M = CITY.model;
const TOWN: Zone[] = [
  { x0: -R, x1: R, z0: -32.05, z1: -17.42, ...out }, // наша улица идёт дальше в обе стороны
  { x0: -R, x1: M.x0 + 1, z0: -R, z1: R, ...out },
  { x0: M.x1 - 1, x1: R, z0: -R, z1: R, ...out },
  { x0: -R, x1: R, z0: -R, z1: M.z0 + 1, ...out },
  { x0: -R, x1: R, z0: M.z1 - 1, z1: R, ...out },
];
const roomsAt = sorted(ZONES, 0.2);
const zonesAt = (p: Spot): readonly Zone[] => {
  const town = TOWN.filter((q) => inBox(q, p, -0.2));
  return town.length ? [...roomsAt(p), ...town] : roomsAt(p);
};
const floorsAt = sorted(FLOORS, 0.01);
const within = (p: Spot, gap: number, feet: number) => zonesAt(p).some((q) => here(q, feet) && inBox(q, p, gap));

// --- препятствия, которые не двигаются ---
const BLOCKS: Block[] = [
  ...PILLARS.map((p) => toWorld(p.x + p.size / 2, p.y + p.size / 2)).map((p) => block(p.x, p.z, 0.44, 0.44, 0, 0, "hall", true)),
  block(TITHE.x, TITHE.z, TITHE.w, TITHE.d),
  // на сцене: верхняя ступень со снегом и ёлками, рояль с банкеткой, стол с книгами, кафедра, мониторы (как в build_venue.py)
  block(stage.x, back + upperD / 2 + 0.15, upperW + 0.5, upperD + 0.3, 0, 0, "hall", true),
  block(stage.x - 3.85, stage.z + 0.65, 1.5, 2.3, 0, 0, "hall", true),
  block(stage.x - 2.35, stage.z + 0.8, 1.26, 0.5), // синтезатор
  block(stage.x - 3, stage.z + 2.02, 0.42, 0.42), // подставка с микрофонами
  block(0.35, D - 0.4, 0.5, 0.62), // стопки стульев у задней стены
  block(-0.35, D - 0.4, 0.5, 0.62),
  block(stage.x + 2.9, stage.z + 1.25, 0.42, 0.42),
  block(stage.x + 4.35, stage.z + 0.3, 1.1, 1.3),
  block(stage.x, front - 0.42, 0.66, 0.42),
  ...[-4.3, -1.75, 1.75, 4.1].map((x) => block(stage.x + x, front - 0.43, 0.6, 0.42)),
  // коридор (мебель — как в build_corridor.py): угловые вешалки, скамья, пальма, зеркало, тумба, кулер
  ...(
    [
      [CORRIDOR.x0 + 0.52, Z0 + 0.12, 1.04, 0.24],
      [CORRIDOR.x0 + 0.12, Z0 + 0.58, 0.24, 1.16],
      [CORRIDOR.x0 + 0.4, Z1 - 0.12, 0.8, 0.24],
      [CORRIDOR.x0 + 0.12, Z1 - 0.52, 0.24, 1.04],
      [CORRIDOR.x1 - 0.3, Z0 + 1.875, 0.6, 1.4],
      [CORRIDOR.x1 - 0.3, Z0 + 2.98, 0.6, 0.45],
      [CORRIDOR.x1 - 0.08, Z0 + CORRIDOR.mirror.z, 0.16, CORRIDOR.mirror.w + 0.3],
      [CORRIDOR.x1 - 0.22, Z0 + 5.05, 0.44, 0.5],
      [CORRIDOR.x1 - 0.2, Z0 + 5.72, 0.4, 0.34],
      [REGISTER.x, REGISTER.z, REGISTER.w, REGISTER.d],
    ] as const
  ).map(([x, z, w, d]) => block(x, z, w, d, 0, 0, "corridor")),
  ...PARTS.flatMap((part) => PLANS[part].blocks.map((b) => block(b.x, b.z, b.w, b.d, b.deg, b.y, part, !!b.tall))),
];

/** Видно ли с этой точки проём: идёт ли к нему хоть одна прямая по комнатам, не через стену. Ответ помнится для каждой четверти метра */
const sights = new Map<string, boolean>();
export function inSight(eye: Spot & { y: number }, l: Link): boolean {
  if (Math.hypot(eye.x - l.x, eye.z - l.z) < 1.5) return true;
  const [x, y, z] = [eye.x, eye.y, eye.z].map((v) => Math.round(v * 4) / 4);
  const key = `${x},${y},${z},${l.x},${l.z}`;
  let yes = sights.get(key);
  if (yes === undefined) {
    const across = Math.abs(l.z - 7.65) < 0.3 || Math.abs(l.z + 7.65) < 0.01 || l.parts.includes("cellar") || l.parts.includes("attic"); // проём в стене вдоль x
    yes = [-0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6].some((k) => {
      const to = { x: l.x + (across ? k : 0), z: l.z + (across ? 0 : k) };
      const n = Math.ceil(Math.hypot(to.x - x, to.z - z) / 0.1);
      for (let i = 0; i <= n; i++) {
        const [px, py, pz] = [x + ((to.x - x) * i) / n, y + ((l.y - y) * i) / n, z + ((to.z - z) * i) / n];
        const p = { x: px, z: pz };
        if (!zonesAt(p).some((q) => py > Math.min(q.y0, q.y1) - 0.3 && py < q.c + 0.3 && inBox(q, p, -0.14))) return false;
      }
      return true;
    });
    if (sights.size > 4000) sights.clear();
    sights.set(key, yes);
  }
  return yes;
}

const near = new Map<number, Block[]>();
for (const b of BLOCKS) {
  const [rx, rz] = [Math.abs(b.hw * b.cos) + Math.abs(b.hd * b.sin) + 0.3, Math.abs(b.hw * b.sin) + Math.abs(b.hd * b.cos) + 0.3];
  for (let i = Math.floor(b.x - rx); i <= Math.floor(b.x + rx); i++)
    for (let j = Math.floor(b.z - rz); j <= Math.floor(b.z + rz); j++) {
      const k = i * 1000 + j;
      if (!near.has(k)) near.set(k, []);
      near.get(k)!.push(b);
    }
}
const NONE: Block[] = [];
// дома города: их тысячи, поэтому клетки крупнее
const GRID = 8;
const town = new Map<number, Block[]>();
for (const h of HOUSES) {
  const b: Block = { x: h.x, z: h.z, hw: h.w / 2, hd: h.d / 2, cos: Math.cos(h.a), sin: Math.sin(h.a), y: -0.4, tall: true, part: "yard" };
  const r = Math.hypot(b.hw, b.hd) + 2.5;
  for (let i = Math.floor((b.x - r) / GRID); i <= Math.floor((b.x + r) / GRID); i++)
    for (let j = Math.floor((b.z - r) / GRID); j <= Math.floor((b.z + r) / GRID); j++) {
      const k = i * 1000 + j;
      if (!town.has(k)) town.set(k, []);
      town.get(k)!.push(b);
    }
}
/** Столбы и стволы на улицах города: их ставит тот, кто рисует город. Повторная расстановка ничего не добавляет */
const posted = new Set<string>();
export function addPosts(list: readonly { x: number; z: number }[], half = 0.2) {
  for (const { x, z } of list) {
    const key = `${x.toFixed(1)},${z.toFixed(1)}`;
    if (posted.has(key)) continue;
    posted.add(key);
    const b: Block = { x, z, hw: half, hd: half, cos: 1, sin: 0, y: -0.4, tall: true, part: "yard" };
    for (let i = Math.floor((x - 3) / GRID); i <= Math.floor((x + 3) / GRID); i++)
      for (let j = Math.floor((z - 3) / GRID); j <= Math.floor((z + 3) / GRID); j++) {
        const k = i * 1000 + j;
        if (!town.has(k)) town.set(k, []);
        town.get(k)!.push(b);
      }
  }
}

/** Наехала чужая машина: человека отодвигает к ближнему борту, сквозь неё не пройти */
export function bump(at: Spot, cars: readonly Car[]): Spot {
  const r = WALK.radius;
  for (const car of cars) {
    const b = carBlock(car);
    const [dx, dz] = [at.x - b.x, at.z - b.z];
    const [u, v] = [dx * b.cos + dz * b.sin, dz * b.cos - dx * b.sin];
    const [du, dv] = [b.hw + r - Math.abs(u), b.hd + r - Math.abs(v)];
    if (du <= 0 || dv <= 0) continue;
    const [nu, nv] = du < dv ? [u + Math.sign(u || 1) * du, v] : [u, v + Math.sign(v || 1) * dv];
    return { x: b.x + nu * b.cos - nv * b.sin, z: b.z + nu * b.sin + nv * b.cos };
  }
  return at;
}

/** Препятствия рядом с точкой: мебель и стены церкви и дома города */
function blocksAt(x: number, z: number): readonly Block[] {
  const own = near.get(cell(x, z)) ?? NONE;
  const far = town.get(Math.floor(x / GRID) * 1000 + Math.floor(z / GRID));
  return far ? [...own, ...far] : own;
}
const standing = (b: Block, feet: number) => opened.has(b.part) && Math.abs(feet - b.y) < 1.2;
const hits = (b: Block, { x, z }: Spot, r: number) => {
  const [dx, dz] = [x - b.x, z - b.z];
  const ox = Math.max(0, Math.abs(dx * b.cos + dz * b.sin) - b.hw);
  const oz = Math.max(0, Math.abs(dz * b.cos - dx * b.sin) - b.hd);
  return ox * ox + oz * oz < r * r;
};

// --- двери ---
export type Door = { key: string; part: Part; id: string; hinge: Spot; y: number; w: number; h: number; shut: number; ajar: number; open: boolean; /** её с размаху захлопывают */ slam: boolean; /** где створка сейчас, пока двигается */ now?: number; /** середина проёма */ at: Spot };
export const DOORS: Door[] = PARTS.flatMap((part) =>
  PLANS[part].doors.map((d) => ({
    key: `${part}.${d.pair ?? d.id}`, part, id: d.id, hinge: { x: d.x, z: d.z }, y: d.y, w: d.w, h: d.h, shut: d.shut, ajar: d.open, open: !!d.on, slam: false,
    at: { x: d.x + (Math.cos(d.shut) * d.w) / (d.pair ? 1 : 2), z: d.z - (Math.sin(d.shut) * d.w) / (d.pair ? 1 : 2) },
  })),
);
const leaf = (d: Door, a = d.open ? d.ajar : d.shut): Block => {
  return { x: d.hinge.x + (Math.cos(a) * d.w) / 2, z: d.hinge.z - (Math.sin(a) * d.w) / 2, hw: d.w / 2, hd: 0.03, cos: Math.cos(a), sin: -Math.sin(a), y: d.y, tall: true, part: d.part };
};
let leaves = DOORS.map((d) => leaf(d));
/** Дверь открыта, если открыта хотя бы одна створка */
export const doorOpen = (key: string) => DOORS.some((d) => d.key === key && d.open);
export function setDoor(key: string, open: boolean, slam = false) {
  for (const d of DOORS) if (d.key === key) Object.assign(d, { open, slam });
  leaves = DOORS.map((d) => leaf(d));
}
/** Что только что стукнуло: створка захлопнулась или закрылась, стул качнулся и встал. Прогулка забирает это и озвучивает */
export type Knock = Spot & { y: number; kind: "slam" | "latch" | "chair" };
export const knocks: Knock[] = [];

// --- машины, на которых ездят ---
/** Машина на улице или во дворе. yaw — куда смотрит капот, как у человека: 0 — к −z */
export type Car = Spot & { yaw: number };
export const CAR = { long: 4.36, wide: 1.86, y: -0.3 };
const carBlock = ({ x, z, yaw }: Car): Block => ({ x, z, hw: CAR.long / 2, hd: CAR.wide / 2, cos: -Math.sin(yaw), sin: -Math.cos(yaw), y: CAR.y, tall: false, part: "yard" });
let parked: Block[] = [];
/** Где сейчас стоят машины: человек их обходит */
export const parkCars = (cars: readonly Car[]) => void (parked = cars.map(carBlock));
/** Открытые ворота машине не мешают: узкий проём и без них непросто пройти */
const shutLeaves = () => leaves.filter((_, i) => !DOORS[i].open);
/** Дальше каменной стены, в саду, машины не ездят */
const GATEWAY = 31.5;
/** Может ли машина оказаться здесь: не на сугробе, не в воротах, не в другой машине и не на человеке. Из тесноты выехать можно */
export function carFits(now: Car, next: Car, cars: readonly Car[], people: readonly Spot[]): boolean {
  const [a, b] = [carBlock(now), carBlock(next)];
  const rim = corners(b);
  if (![...rim, ...rim.map((p, i) => ({ x: (p.x + rim[(i + 1) % 4].x) / 2, z: (p.z + rim[(i + 1) % 4].z) / 2 }))].every((p) => (p.z < GATEWAY || !atChurch(p)) && within(p, 0.01, CAR.y))) return false;
  const around = new Set<Block>();
  for (let i = -3; i <= 3; i++)
    for (let j = -1; j <= 1; j++) {
      const [l, w] = [(i / 3) * b.hw, j * b.hd];
      for (const o of blocksAt(b.x + l * b.cos - w * b.sin, b.z + l * b.sin + w * b.cos)) around.add(o);
    }
  for (const o of [...around, ...shutLeaves(), ...cars.map(carBlock)]) {
    if (!standing(o, CAR.y)) continue;
    const deep = overlap(b, o);
    if (deep > 0.004 && deep > overlap(a, o) + 1e-6) return false;
  }
  return !people.some((p) => hits(b, p, 0.3) && !hits(a, p, 0.3));
}
/** Расстояние от человека до борта машины, м */
export function toCar(at: Spot, car: Car): number {
  const b = carBlock(car);
  const [dx, dz] = [at.x - b.x, at.z - b.z];
  return Math.hypot(Math.max(0, Math.abs(dx * b.cos + dz * b.sin) - b.hw), Math.max(0, Math.abs(dz * b.cos - dx * b.sin) - b.hd));
}

// --- стулья, которые можно двигать ---
/** pull — на сколько стул отодвигается, чтобы сесть */
export type Loose = Spot & { id: string; part: Part; kind: string; y: number; yaw: number; w: number; d: number; pull: number; home: Spot & { yaw: number; y: number } };
export const LOOSE: Loose[] = [
  // в зале стулья рядами, столов на прогулке нет: сиденьем к сцене, отодвигать их не нужно
  ...SEATS.map((s, i) => ({ id: s.id, p: toWorld(ROW_SEATS[i].x, ROW_SEATS[i].y) })).map(({ id, p }) => ({ id, part: "hall" as Part, kind: "hall", ...p, y: 0, yaw: 0, w: 0.42, d: 0.46, pull: 0, home: { ...p, yaw: 0, y: 0 } })),
  // в планах yaw 0 — сиденьем к +z, у людей и стульев зала — к −z
  ...PARTS.flatMap((part) => PLANS[part].chairs.map((c, i) => ({ id: `${part}:${i}`, part, kind: c.kind, x: c.x, z: c.z, y: c.y, yaw: c.yaw + Math.PI, w: c.w, d: c.d, pull: 0, home: { x: c.x, z: c.z, yaw: c.yaw + Math.PI, y: c.y } }))),
];
const looseById = new Map(LOOSE.map((c) => [c.id, c]));
export const looseChair = (id: string) => looseById.get(id);
const seatBlock = (c: Pick<Loose, "x" | "z" | "yaw" | "w" | "d" | "y" | "part">): Block => ({ x: c.x, z: c.z, hw: c.w / 2, hd: c.d / 2, cos: Math.cos(c.yaw), sin: -Math.sin(c.yaw), y: c.y, tall: false, part: c.part });
const seatBlocks = new Map(LOOSE.map((c) => [c.id, seatBlock(c)]));
/** Стулья по клеткам: мешать могут только соседние, а во всей церкви их сотни */
const AROUND = 1.5;
const chairCells = new Map<number, Loose[]>();
const chairCell = (i: number, j: number) => i * 1000 + j;
const cellOf = new Map<Loose, number>();
function settle(c: Loose) {
  const k = chairCell(Math.floor(c.x / AROUND), Math.floor(c.z / AROUND));
  const was = cellOf.get(c);
  if (was === k) return;
  if (was !== undefined) chairCells.set(was, chairCells.get(was)!.filter((o) => o !== c));
  chairCells.set(k, [...(chairCells.get(k) ?? []), c]);
  cellOf.set(c, k);
}
LOOSE.forEach(settle);
/** Стулья, которые сдвинулись с прошлого кадра: сцена переставляет только их */
export const shifted = new Set<Loose>();
let stuck: (id: string) => boolean = () => false;
/** На занятых стульях сидят люди: такие не толкнуть */
export const pinChairs = (taken: (id: string) => boolean) => void (stuck = taken);
export const pinned = (id: string) => stuck(id);
/** Стулья, которые сдвинул или поставил человек (или дядя Коля): общая прогулка рассылает их остальным */
export const movedHere = new Set<Loose>();
/** quiet — рассказывать остальным не нужно: стул ещё несут или его сдвинули не здесь */
export function putChair(c: Loose, to: Partial<Pick<Loose, "x" | "z" | "yaw" | "y">>, quiet = false) {
  if (!quiet) movedHere.add(c);
  Object.assign(c, to);
  seatBlocks.set(c.id, seatBlock(c));
  settle(c);
  shifted.add(c);
}
/** Стул в руках: пока его не поставили, он никому не мешает */
let held: Loose | null = null;
export const heldChair = () => held;
/** Стулья в чужих руках: пока их несут, они никому не мешают и взять их нельзя */
export const away = new Set<Loose>();
const inHands = (c: Loose) => c === held || away.has(c);
/** Стул из рук забрали: его уже несёт другой */
export const letGo = () => void (held = null);
/** Насколько стул приподнят, когда его несут, м */
export const LIFT = 0.2;
export function takeChair(c: Loose): boolean {
  if (held || inHands(c) || stuck(c.id) || !opened.has(c.part)) return false;
  held = c;
  rocks.delete(c);
  shifted.add(c);
  return true;
}
/** Нести стул перед собой, спинкой к себе; у стены руки сгибаются */
export function holdChair(at: Spot, yaw: number, feet: number) {
  if (held) carryChair(held, at, yaw, feet);
}
/** Где стул, который несёт человек */
export function carryChair(c: Loose, at: Spot, yaw: number, feet: number) {
  const [dx, dz] = [-Math.sin(yaw), -Math.cos(yaw)];
  const far = Math.min(0.62, Math.max(0.3, clearance(at, dx, dz, 0.95, feet) - 0.3));
  putChair(c, { x: at.x + dx * far, z: at.z + dz * far, yaw, y: feet + LIFT }, true);
}
/** Поставить стул перед собой, на свободное место рядом с тем, куда человек смотрит. false — некуда */
export function dropChair(at: Spot, yaw: number, feet: number): boolean {
  const c = held;
  if (!c) return false;
  const ahead = { x: at.x - Math.sin(yaw) * 0.62, z: at.z - Math.cos(yaw) * 0.62 };
  const nearHome = Math.hypot(c.home.x - ahead.x, c.home.z - ahead.z) < 0.45 && Math.abs(c.home.y - feet) < 0.45;
  // ставят почти на место — стул встаёт ровно в свой ряд
  const spots: (Spot & { yaw: number })[] = nearHome ? [c.home] : [];
  for (const far of [0.62, 0.55, 0.72, 0.85, 1])
    for (const side of [0, 0.35, -0.35, 0.7, -0.7]) spots.push({ x: at.x - Math.sin(yaw + side) * far, z: at.z - Math.cos(yaw + side) * far, yaw });
  // в тесноте — туда, где он стоял
  if (Math.hypot(c.home.x - at.x, c.home.z - at.z) < 1.3 && Math.abs(c.home.y - feet) < 0.45) spots.push(c.home);
  for (const p of spots) {
    const y = floorAt(p, feet);
    const next = seatBlock({ ...c, ...p, y });
    if (Math.abs(y - feet) > 0.45 || hits(next, at, WALK.radius)) continue;
    if (p !== c.home) {
      if (partAt(p, y) !== c.part) continue;
      if (corners(next).some((q) => !within(q, 0.01, y) || Math.abs(floorAt(q, y) - y) > 0.04)) continue;
      const around = new Set([next, ...corners(next)].flatMap((q) => blocksAt(q.x, q.z)));
      if ([...around, ...leaves].some((b) => standing(b, y) && overlap(next, b) > 0.01)) continue;
    }
    if (LOOSE.some((o) => o !== c && !inHands(o) && o.part === c.part && Math.abs(o.x - p.x) < 1.6 && Math.abs(o.z - p.z) < 1.6 && overlap(next, seatBlocks.get(o.id)!) > 0.03)) continue;
    held = null;
    putChair(c, { x: p.x, z: p.z, yaw: p.yaw, y });
    return true;
  }
  return false;
}
/** Стул не на своём месте */
export const astray = (c: Loose) => !inHands(c) && (Math.hypot(c.x - c.home.x, c.z - c.home.z) > 0.06 || Math.abs(Math.sin((c.yaw - c.home.yaw) / 2)) > 0.06);

/** Всё как было: двери, стулья, закрыты все помещения, кроме зала */
export function resetWalk() {
  opened.clear();
  opened.add("hall");
  DOORS.forEach((d) => Object.assign(d, { open: !!PLANS[d.part].doors.find((p) => p.id === d.id)!.on, slam: false }));
  held = null;
  parked = [];
  away.clear();
  rocks.clear();
  press = null;
  yielding.clear();
  vain = 0;
  knocks.length = 0;
  leaves = DOORS.map((d) => leaf(d));
  for (const c of LOOSE) if (astray(c)) putChair(c, c.home);
  movedHere.clear();
  stuck = () => false;
}

/** Углы повёрнутого прямоугольника */
const corners = (b: Block): Spot[] => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => ({ x: b.x + i * b.hw * b.cos - j * b.hd * b.sin, z: b.z + i * b.hw * b.sin + j * b.hd * b.cos }));
/** Насколько глубоко один прямоугольник вошёл в другой, м; 0 — не касаются */
function overlap(a: Block, b: Block): number {
  let least = Infinity;
  for (const q of [a, b])
    for (const [ux, uz] of [[q.cos, q.sin], [-q.sin, q.cos]]) {
      const half = (o: Block) => o.hw * Math.abs(o.cos * ux + o.sin * uz) + o.hd * Math.abs(-o.sin * ux + o.cos * uz);
      const gap = half(a) + half(b) - Math.abs((a.x - b.x) * ux + (a.z - b.z) * uz);
      if (gap <= 0) return 0;
      least = Math.min(least, gap);
    }
  return least;
}
/** Можно ли поставить стул так: не глубже в стену или стол, чем он уже стоит, и не с лестницы */
function fits(now: Block, next: Block): boolean {
  if (partAt(next, next.y) !== next.part && partAt(now, now.y) === now.part) return false; // стул остаётся в своей части церкви
  if (corners(next).some((p) => !within(p, 0.01, next.y) || Math.abs(floorAt(p, next.y) - next.y) > 0.04)) return false;
  const around = new Set([next, ...corners(next)].flatMap((p) => blocksAt(p.x, p.z)));
  for (const b of [...around, ...leaves]) {
    if (!standing(b, next.y)) continue;
    const deep = overlap(next, b);
    if (deep > 0.004 && deep > overlap(now, b) + 0.001) return false;
  }
  return true;
}
/** Человек me толкает стул на (dx, dz), from — откуда пришёлся толчок: стул едет, поворачивается и задевает соседние. false — упёрся */
function shove(c: Loose, dx: number, dz: number, me: Spot, from: Spot = me, depth = 0): boolean {
  if (stuck(c.id) || !opened.has(c.part) || depth > 1) return false;
  const now = seatBlocks.get(c.id)!;
  // толчок сбоку от середины разворачивает стул
  const [rx, rz] = [from.x - now.x, from.z - now.z];
  const twist = Math.max(-0.05, Math.min(0.05, (rz * dx - rx * dz) * 2.2));
  for (const spin of [twist, 0]) {
    const next = seatBlock({ ...c, x: c.x + dx, z: c.z + dz, yaw: c.yaw + spin });
    if (!fits(now, next) || (hits(next, me, WALK.radius) && !hits(now, me, WALK.radius))) continue;
    const ok = LOOSE.every((o) => {
      if (o === c || inHands(o) || o.part !== c.part || Math.abs(o.x - next.x) > 1.6 || Math.abs(o.z - next.z) > 1.6) return true;
      const b = seatBlocks.get(o.id)!;
      const deep = overlap(next, b);
      if (deep < 0.004 || deep <= overlap(now, b) + 0.001) return true;
      return shove(o, dx, dz, me, next, depth + 1);
    });
    if (!ok) continue;
    putChair(c, { x: c.x + dx, z: c.z + dz, yaw: c.yaw + spin });
    return true;
  }
  return false;
}
/**
 * Стул качнулся от удара и встаёт обратно: сам он не падает. x и z — куда толкнули, в осях стула; t — сколько прошло, мс; a — размах, рад.
 * Это только вид: место стула не меняется.
 */
export type Rock = { x: number; z: number; a: number; t: number };
export const rocks = new Map<Loose, Rock>();
function rock(c: Loose, dx: number, dz: number, a: number) {
  if (rocks.has(c) || stuck(c.id)) return;
  const [x, z] = [dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw), dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw)];
  const side = Math.abs(x) > Math.abs(z);
  rocks.set(c, { x: side ? Math.sign(x) : 0, z: side ? 0 : Math.sign(z), a, t: 0 });
  shifted.add(c);
}
/** Во что человек упёрся и сколько уже давит, м непройденного пути */
let press: { c: Loose; far: number } | null = null;
/** Сколько человек шёл в сдвинутый стул и не продвинулся, м */
let vain = 0;
/** Ножки сразу не едут: задетый на ходу стул остаётся на месте, сдвинется только тот, на который давят */
const GRIP = 0.22;
/** Насколько толкать стул медленнее, чем идти рядом с ним */
const HEAVY = 0.7;

/** Комната, в которой находится точка */
export const roomAt = ({ x, z }: Spot, feet: number, gap = 0): Room | undefined => PLACES.find((r) => opened.has(r.part) && inBox(r, { x, z }, -gap) && feet > r.y - 0.7 && feet < r.y + r.h - 0.3);
/** Часть церкви, где стоит человек */
export const partAt = (at: Spot, feet: number): Part => zonesAt(at).find((q) => here(q, feet) && q.solid && inBox(q, at))?.part ?? zonesAt(at).find((q) => here(q, feet) && inBox(q, at))?.part ?? "hall";

/** Насколько высоко может подняться камера: в дверях и под аркой ниже, чем в зале */
export function ceilingAt(at: Spot, feet = 0): number {
  let low = Infinity;
  for (const q of zonesAt(at)) if (here(q, feet) && inBox(q, at)) low = Math.min(low, q.c - 0.22);
  return low === Infinity ? feet + 2.2 : low;
}

/** Высота пола под человеком, чьи ступни на высоте feet: то, что выше полуметра над ними, — уже другой этаж или стол */
export function floorAt(at: Spot, feet = 0): number {
  const { x, z } = at;
  const reach = feet + 0.5;
  if (feet > -0.55 && feet < 3 && inBox(ZONES[0], at)) {
    const dx = Math.abs(x - stage.x);
    if (dx <= stage.hw && z <= front) return VENUE.stageHeight;
    return dx <= 2.8 && z <= front + 0.34 ? VENUE.stageHeight / 2 : 0;
  }
  let best = -Infinity;
  for (const f of floorsAt(at)) if (f.y > best && f.y <= reach && opened.has(f.part) && inBox(f, at)) best = f.y;
  let spare = -Infinity;
  for (const q of zonesAt(at)) {
    if (q.y0 > reach || !here(q, feet) || !inBox(q, at)) continue;
    if (q.solid) best = Math.max(best, q.y0);
    else spare = Math.max(spare, q.y0);
  }
  return best > -Infinity ? best : spare > -Infinity ? spare : 0;
}

/** Помещается ли человек: chairs и doors — считать ли стулья и створки (дядя Коля двери открывает сам) */
export function free(at: Spot, feet = 0, { chairs = true, doors = true } = {}): boolean {
  const r = WALK.radius;
  if (!within(at, r, feet)) return false;
  for (const b of blocksAt(at.x, at.z)) if (standing(b, feet) && hits(b, at, r)) return false;
  for (const b of parked) if (standing(b, feet) && hits(b, at, r)) return false;
  if (doors) for (const b of leaves) if (standing(b, feet) && hits(b, at, r)) return false;
  return !chairs || !inTheWay(at, feet);
}
/**
 * Сдвинутые стулья, которые не поддались: их поставили в проёме, на них сидят, или они сцепились. Стулья общие для всех,
 * и один такой запер бы зал каждому. Кто упёрся и давит, проходит насквозь; отошёл — стул снова настоящий.
 */
const yielding = new Set<Loose>();
const GIVE_UP = 0.6;
/** Стул, который мешает пройти */
function inTheWay(at: Spot, feet: number): Loose | undefined {
  const [i, j] = [Math.floor(at.x / AROUND), Math.floor(at.z / AROUND)];
  for (let a = i - 1; a <= i + 1; a++)
    for (let b = j - 1; b <= j + 1; b++)
      for (const c of chairCells.get(chairCell(a, b)) ?? []) {
        if (inHands(c) || yielding.has(c) || !opened.has(c.part) || Math.abs(feet - c.y) > 0.75) continue;
        if (hits(seatBlocks.get(c.id)!, at, WALK.radius)) return c;
      }
}

/** Сколько стульев сдвинулось за последний move: толкать их тяжелее, чем идти */
export const pushing = { count: 0 };
/**
 * Шаг с обходом: если прямо не пройти, человек скользит вдоль препятствия. feet — высота ступней: в прыжке можно
 * оказаться там, куда шагом не подняться. Спуститься можно с любой высоты. force — с какой скоростью человек налетает
 * на стулья: 0 — обходит их, иначе толкает, а с разбега они качаются.
 */
export function move(from: Spot, dx: number, dz: number, feet = floorAt(from), force = 0): Spot {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.05));
  pushing.count = 0;
  let touched = false;
  let at = from;
  for (const c of yielding) if (Math.hypot(c.x - from.x, c.z - from.z) > 1.2) yielding.delete(c);
  for (let i = 0; i < steps; i++) {
    let [sx, sz] = [dx / steps, dz / steps];
    const slide = (a: number) => ({ x: at.x + (sx * Math.cos(a) - sz * Math.sin(a)) * Math.cos(a), z: at.z + (sx * Math.sin(a) + sz * Math.cos(a)) * Math.cos(a) });
    const open = (p: Spot) => free(p, feet) && floorAt(p, feet) - feet <= WALK.climb;
    const c = force > 0 ? inTheWay({ x: at.x + sx, z: at.z + sz }, feet) : undefined;
    // задел краем — обходит; упёрся — давит, пока стул не поедет
    if (c && ![0.5, -0.5, 1, -1].some((a) => open(slide(a)))) {
      touched = true;
      pushing.count++;
      if (press?.c !== c) {
        press = { c, far: 0 };
        rock(c, sx, sz, force > 1.75 ? 0.15 : 0.035);
      }
      press.far += Math.hypot(sx, sz);
      if (press.far > GRIP) {
        [sx, sz] = [sx * HEAVY, sz * HEAVY];
        for (let k = 0; k < 2; k++) {
          const next = inTheWay({ x: at.x + sx, z: at.z + sz }, feet);
          if (!next || !shove(next, sx, sz, at)) break;
        }
      }
    }
    const next = [0, 0.5, -0.5, 1, -1, 1.35, -1.35].map(slide).find(open);
    if (!next) break;
    at = next;
    feet = Math.max(feet, floorAt(at, feet));
  }
  if (force > 0 && !touched && (dx || dz)) press = null;
  const want = Math.hypot(dx, dz);
  if (force > 0 && want) {
    // топчется на месте: считается и тот, кого водит вдоль стула туда-сюда
    const gone = ((at.x - from.x) * dx + (at.z - from.z) * dz) / want;
    const c = gone < want * 0.25 ? inTheWay({ x: at.x + (dx / want) * 0.06, z: at.z + (dz / want) * 0.06 }, feet) : undefined;
    if (!c) vain = Math.max(0, vain - gone);
    else if (astray(c) && (vain += want - gone) > GIVE_UP) {
      // в куче за одним стулом стоит другой: расступаются все, кто рядом
      for (const o of LOOSE) if (o.part === c.part && astray(o) && Math.hypot(o.x - c.x, o.z - c.z) < 1) yielding.add(o);
      vain = 0;
    }
  }
  return at;
}
/** Идёт ли створка этой двери сквозь человека, пока открывается или закрывается */
function swept(d: Door, at: Spot, feet: number): boolean {
  if (Math.abs(feet - d.y) > 1.2) return false;
  const [dx, dz] = [at.x - d.hinge.x, at.z - d.hinge.z];
  const far = Math.hypot(dx, dz);
  if (far > d.w + WALK.radius) return false;
  const [lo, hi] = [Math.min(d.shut, d.ajar), Math.max(d.shut, d.ajar)];
  const side = Math.asin(Math.min(1, WALK.radius / Math.max(far, 0.01)));
  const mid = (lo + hi) / 2;
  const off = Math.atan2(-dz, dx) - mid;
  return Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < (hi - lo) / 2 + side * 0.6;
}
/** Прямой путь между точками не идёт сквозь стену */
const direct = (a: Spot, b: Spot, feet: number) => [0.25, 0.5, 0.75].every((k) => within({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }, 0.02, feet));
/** Ближайшее свободное место: закрытая дверь или придвинутый стул могли оказаться прямо на человеке. door — дверь, которая сейчас двигается: из-под створки отходят */
export function escape(at: Spot, feet: number, door?: string): Spot {
  const moving = door ? DOORS.filter((d) => d.key === door) : [];
  if (free(at, feet) && !moving.some((d) => swept(d, at, feet))) return at;
  if (moving.length)
    for (let r = 0.05; r < 1.5; r += 0.05)
      for (let a = 0; a < 24; a++) {
        const p = { x: at.x + Math.cos((a * Math.PI) / 12) * r, z: at.z + Math.sin((a * Math.PI) / 12) * r };
        if (free(p, feet) && !moving.some((d) => swept(d, p, feet)) && direct(at, p, feet) && Math.abs(floorAt(p, feet) - feet) <= WALK.climb) return p;
      }
  if (free(at, feet)) return at;
  for (let r = 0.05; r < 1.2; r += 0.05)
    for (let a = 0; a < 16; a++) {
      const p = { x: at.x + Math.cos((a * Math.PI) / 8) * r, z: at.z + Math.sin((a * Math.PI) / 8) * r };
      if (free(p, feet) && direct(at, p, feet) && Math.abs(floorAt(p, feet) - feet) <= WALK.climb) return p;
    }
  return at;
}

const TURN = 0.0052;
/**
 * Поворот головы, как в Minecraft: палец или мышь вправо — смотрим вправо, вниз — вниз. dx и dy — путь по экрану, px.
 * yaw растёт влево (0 — к сцене), pitch — вверх.
 */
export const turn = (view: { yaw: number; pitch: number }, dx: number, dy: number, limit: number) => ({
  yaw: view.yaw - dx * TURN,
  pitch: Math.min(limit, Math.max(-limit, view.pitch - dy * TURN)),
});

/** Как далеко вещь и смотрит ли на неё человек: 1 — прямо, 0 — боком */
export function sight(thing: Spot, at: Spot, yaw: number): { far: number; ahead: number } {
  const [dx, dz] = [thing.x - at.x, thing.z - at.z];
  const far = Math.hypot(dx, dz);
  return { far, ahead: (-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / far };
}
const facing = (thing: Spot, reach: number, least = 0.6) => (at: Spot, yaw: number, feet = 0): boolean => {
  if (Math.abs(feet) > 0.6) return false; // под залом другой этаж
  const { far, ahead } = sight(thing, at, yaw);
  return far < reach && ahead > least;
};
/** Человек стоит у выключателей зала и смотрит в их сторону */
export const atSwitches = facing(SWITCHES, 1.7);
/** То же у ящика для десятины */
export const atTithe = facing(TITHE, 1.7);

/** Ближайшее из того, на что человек смотрит */
function ahead<T>(at: Spot, yaw: number, things: Iterable<T>, where: (t: T) => Spot, reach: number, least: number): T | null {
  let best: T | null = null;
  let score = Infinity;
  for (const t of things) {
    const p = where(t);
    const [dx, dz] = [p.x - at.x, p.z - at.z];
    const d = Math.hypot(dx, dz) || 1e-6;
    if (d > reach) continue;
    const look = (-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / d;
    if (look < least || d * (2 - look) >= score) continue;
    best = t;
    score = d * (2 - look);
  }
  return best;
}
/** Дверь перед человеком: видна створка или сам проём. handle — где у неё ручка */
export type DoorAhead = { key: string; open: boolean; handle: Spot & { y: number } };
/** За дверью ещё не всё загружено: открывать её рано, там пустота */
export const doorWaits = (key: string) => (LINKS.find((l) => l.door === key)?.parts ?? []).some((p) => !opened.has(p));
/** Человек стоит перед такой дверью и смотрит на неё */
export const waitsAhead = (at: Spot, yaw: number, feet: number): string | null => ahead(at, yaw, DOORS.filter((d) => doorWaits(d.key) && Math.abs(feet - d.y) < 1), (d) => d.at, 1.35, 0.5)?.key ?? null;
export function doorAhead(at: Spot, yaw: number, feet: number): DoorAhead | null {
  const level = DOORS.filter((d) => opened.has(d.part) && !doorWaits(d.key) && Math.abs(feet - d.y) < 1);
  const handle = (d: Door) => {
    const a = d.open ? d.ajar : d.shut;
    return { x: d.hinge.x + Math.cos(a) * (d.w - 0.08), z: d.hinge.z - Math.sin(a) * (d.w - 0.08) };
  };
  const seen = level.flatMap((d) => [{ d, p: d.at }, { d, p: handle(d) }, { d, p: { x: (handle(d).x + d.hinge.x) / 2, z: (handle(d).z + d.hinge.z) / 2 } }]);
  const d = ahead(at, yaw, seen, (q) => q.p, 1.35, 0.5)?.d;
  return d ? { key: d.key, open: doorOpen(d.key), handle: { ...handle(d), y: d.y + Math.min(1, d.h - 0.2) } } : null;
}
const spotsOf = (kind: string) => PARTS.flatMap((part) => PLANS[part].spots.filter((s) => s.kind === kind).map((s) => ({ ...s, part })));
const KEYS = PARTS.flatMap((part) => PLANS[part].switches.map((s, i) => ({ ...s, part, id: `${part}:${i}` })));
export type WallSwitch = (typeof KEYS)[number];
/** Выключатель в комнате, до которого можно дотянуться */
export const switchAhead = (at: Spot, yaw: number, feet: number): WallSwitch | null => ahead(at, yaw, KEYS.filter((s) => opened.has(s.part) && Math.abs(feet + 1.05 - s.y) < 1), (s) => s, 1.35, 0.55);
/** Где стоят метла и кресло у компьютера */
export const [BROOM] = spotsOf("broom");
export const [DESK] = spotsOf("pc");

/** Стул, на который можно сесть. loose — его можно двигать; у лавок и диванов его нет */
export type Chair = Spot & { id: string; yaw: number; y: number; pull: number; loose: Loose | null };
const PEWS: Chair[] = [...spotsOf("seat"), ...spotsOf("pc")].map((s, i) => ({ id: `${s.kind}:${i}`, x: s.x, z: s.z, y: s.y, yaw: s.yaw + Math.PI, pull: 0, loose: null, part: s.part }));
/** Номер места для общей прогулки: сначала стулья, потом лавки и диваны; −1 — такого нет */
const PLACES_TO_SIT = [...LOOSE, ...PEWS].map((c) => c.id);
const placeNumbers = new Map(PLACES_TO_SIT.map((id, i) => [id, i]));
export const placeNumber = (id: string) => placeNumbers.get(id) ?? -1;
export const placeAt = (i: number): string | null => PLACES_TO_SIT[i] ?? null;
export const deskChair = (c: Chair) => c.id.startsWith("pc:");

/** Стул, на который человек смотрит с расстояния вытянутой руки; yaw — куда повёрнута голова (0 — к сцене) */
export function chairAhead(at: Spot, yaw: number, vacant: (id: string) => boolean, feet = 0): Chair | null {
  let best: Chair | null = null;
  let least = Infinity;
  const look = (c: Spot & { id: string; y: number }, make: () => Chair) => {
    const { far, ahead } = sight(c, at, yaw);
    const score = far * (2 - ahead);
    // вплотную хватает и стула сбоку, издалека на него надо смотреть
    if (far > 1.2 || Math.abs(feet - c.y) > 0.75 || ahead < (far < 0.85 ? -0.1 : 0.55) || score >= least || !vacant(c.id)) return;
    best = make();
    least = score;
  };
  for (const c of LOOSE) if (!inHands(c) && opened.has(c.part)) look(c, () => ({ id: c.id, x: c.x, z: c.z, y: c.y, yaw: c.yaw, pull: c.pull, loose: c }));
  for (const c of PEWS) if (opened.has((c as Chair & { part: Part }).part)) look(c, () => c);
  return best;
}

/** Сколько длится вся посадка, с */
export const SIT_SECONDS = 1.9;
const ease = (k: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (k - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Посадка за стол, k от 0 до 1: стул отодвигается, человек обходит его сбоку, садится и придвигается к столу.
 * К стулу, перед которым свободно, человек подходит спереди и просто садится.
 * out — на сколько стул отодвинут, sit — насколько человек сел, hold — рука на спинке.
 */
export function sitting(at: Spot, chair: Pick<Chair, "x" | "z" | "yaw" | "pull">, k: number): Spot & { out: number; sit: number; hold: number } {
  const { pull } = chair;
  const out = pull * (ease(k, 0.04, 0.32) - ease(k, 0.78, 1));
  const [bx, bz] = [Math.sin(chair.yaw), Math.cos(chair.yaw)]; // от стола назад
  const [dx, dz] = [at.x - chair.x, at.z - chair.z];
  const [side, behind] = [dx * bz - dz * bx, dx * bx + dz * bz];
  const go = ease(k, 0.24, 0.68);
  // кто стоит за спинкой, отступает вместе со стулом
  const yieldBack = pull && Math.abs(side) < 0.45 && behind > 0 ? Math.max(0, pull * ease(k, 0.04, 0.32) + 0.42 - behind) : 0;
  const from = { x: at.x + bx * yieldBack, z: at.z + bz * yieldBack };
  const s = side < 0 ? -0.62 : 0.62;
  const [across, along] = pull ? [s, 0.3] : behind > 0 ? [s * 1.3, -0.35] : [side * 0.3, -0.5];
  const by = { x: chair.x + bz * across + bx * along, z: chair.z - bx * across + bz * along };
  const to = { x: chair.x + bx * out, z: chair.z + bz * out };
  const mix = (q: "x" | "z") => (1 - go) ** 2 * from[q] + 2 * go * (1 - go) * by[q] + go * go * to[q];
  return { x: mix("x"), z: mix("z"), out, sit: ease(k, 0.56, 0.82), hold: pull ? ease(k, 0, 0.08) * (1 - ease(k, 0.24, 0.4)) : 0 };
}

/** Сколько метров по направлению (dx, dz — единичный вектор) свободно для камеры за спиной, не больше max: столы и стулья ниже её, мешают только стены, колонны и створки */
export function clearance({ x, z }: Spot, dx: number, dz: number, max: number, feet = 0): number {
  const gap = 0.16;
  for (let d = 0.1; d <= max; d += 0.06) {
    const p = { x: x + dx * d, z: z + dz * d };
    if (!within(p, gap, feet)) return Math.max(0, d - 0.06);
    for (const b of blocksAt(p.x, p.z)) if (b.tall && standing(b, feet) && hits(b, p, gap)) return Math.max(0, d - 0.06);
    for (const b of leaves) if (standing(b, feet) && hits(b, p, 0.1)) return Math.max(0, d - 0.06);
  }
  return max;
}

export type Point = { x: number; y: number; z: number };
/** Человек для камеры: столбик; low — сидит */
type Body = Spot & { feet: number; seat: number };
/**
 * Что рядом может загородить камеру, кроме неподвижного: створки (там, где они сейчас), стулья, машины и люди.
 * То, внутри чего человек уже стоит (обнимает друга, сидит на стуле, едет в машине), камере не мешает.
 */
function around(from: Point, max: number, people: readonly Body[]): (p: Point) => boolean {
  const list: { b: Block; gap: number; y0: number; y1: number }[] = [];
  const add = (b: Block, gap: number, high: number) => {
    const far = Math.max(b.hw, b.hd) + gap + max;
    if (Math.abs(b.x - from.x) > far || Math.abs(b.z - from.z) > far) return;
    const it = { b, gap, y0: b.y - 0.1, y1: b.y + high + 0.1 };
    if (!inside(it, from)) list.push(it);
  };
  const inside = ({ b, gap, y0, y1 }: (typeof list)[number], p: Point) => p.y > y0 && p.y < y1 && hits(b, p, gap);
  for (const d of DOORS) if (opened.has(d.part)) add(leaf(d, d.now), 0.1, d.h);
  for (const b of parked) add(b, 0.12, 1.5);
  const [i, j, n] = [Math.floor(from.x / AROUND), Math.floor(from.z / AROUND), Math.ceil(max / AROUND)];
  for (let a = i - n; a <= i + n; a++)
    for (let c = j - n; c <= j + n; c++)
      for (const o of chairCells.get(chairCell(a, c)) ?? []) if (!inHands(o)) add(seatBlocks.get(o.id)!, 0.08, stuck(o.id) ? 1.35 : 0.95);
  for (const q of people) add({ x: q.x, z: q.z, hw: 0.12, hd: 0.12, cos: 1, sin: 0, y: q.feet, tall: false, part: "hall" }, 0.2, q.seat >= 0 ? 1.35 : 1.85);
  return (p) => list.some((o) => inside(o, p));
}
/** Насколько глаза могут начинаться вплотную к вещи: дальше этого камера сквозь неё уже не выходит */
const SQUEEZE = 0.12;
/**
 * Как далеко можно отвести камеру: at(d) — где она окажется, отойдя на d. Проверяется весь путь от головы, поэтому камера не
 * попадёт ни внутрь вещи, ни за неё.
 */
export function leash(at: (d: number) => Point, max: number, people: readonly Body[] = []): number {
  const from = at(0);
  const met = around(from, max + 0.2, people);
  const stops = (p: Point) => solidAt(p.x, p.y, p.z) || met(p);
  let free = !stops(from);
  let good = 0;
  for (let d = 0.05; ; d += 0.05) {
    const to = Math.min(d, max);
    if (!stops(at(to))) [free, good] = [true, to];
    else if (free || to > SQUEEZE) return good;
    if (to === max) return good;
  }
}
/** Глаза упёрлись в ветку или край шкафа: ближайшее свободное место рядом с головой */
export function eyeRoom(eye: Point): Point | null {
  if (!solidAt(eye.x, eye.y, eye.z)) return null;
  for (let r = 0.08; r < 0.9; r += 0.08)
    for (const up of [0, 1, -1, 0.5, -0.5])
      for (let a = 0; a < (Math.abs(up) === 1 ? 1 : 8); a++) {
        const flat = Math.sqrt(1 - up * up) * r;
        const p = { x: eye.x + Math.cos((a * Math.PI) / 4) * flat, y: eye.y + up * r, z: eye.z + Math.sin((a * Math.PI) / 4) * flat };
        if (!solidAt(p.x, p.y, p.z)) return p;
      }
  return null;
}

/** Откуда начинается прогулка: проход между рядами, лицом к сцене; за спиной хватает места для камеры */
export const WALK_START = { x: 0, z: 4.1, feet: 0 };
