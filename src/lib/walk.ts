import { HALL, PILLARS, ROOMS, SEATS, SIZES, STAGE, TABLES } from "./hall-layout";
import { BRETHREN, chairYaw, CORRIDOR, SWITCHES, TITHE, toWorld, VENUE } from "./venue";

/**
 * Прогулка по залу и коридору от первого лица: где можно пройти и на какой высоте пол.
 * Человек — круг радиуса RADIUS, препятствия — повёрнутые прямоугольники. Всё в метрах сцены (см. venue.ts).
 */
type Block = { x: number; z: number; hw: number; hd: number; cos: number; sin: number };
export type Spot = { x: number; z: number };

/** Персонажи на выбор: человек решает сам, по данным гостя ничего не угадывается */
export const HEROES = ["a", "b", "c", "d", "e", "f"] as const;
/** g — тот же парень в жёлтом свитере, только для ников из GOLD_HERO_USERNAMES (организатор) */
export const GOLD = "g" as const;
export type Hero = (typeof HEROES)[number] | typeof GOLD;
/** Какой файл фигуры у персонажа: жёлтый свитер перекрашивается на телефоне из парня «a» */
export const heroModel = (h: Hero): (typeof HEROES)[number] => (h === GOLD ? "a" : h);
/** Персонажи, между которыми человек переключается сам */
export const heroesFor = (gold: boolean): Hero[] => (gold ? [GOLD, ...HEROES.slice(1)] : [...HEROES]);

/** Рост глаз стоя, пригнувшись и сидя; скорости, м/с: спокойный шаг, лёгкий бег, крадучись; climb — ступенька без прыжка; прыжок около 60 см */
export const WALK = { eye: 1.65, low: 1.15, seated: 1.2, speed: 1.3, run: 2.3, sneak: 0.7, radius: 0.2, climb: 0.25, jump: 3.6, gravity: 11 };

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

// братская: стены с открытой дверью, створка у задней стены и стол со стульями (как в build_venue.py)
const rect = (x0: number, x1: number, z0: number, z1: number) => block((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0);
const hut = ROOMS.filter((r) => !r.open).map((r) => toWorld(r.x, r.y))[0];
const hutDoor = { from: D - BRETHREN.door.back - BRETHREN.door.w / 2, to: D - BRETHREN.door.back + BRETHREN.door.w / 2 };
const HUT_WALLS: Block[] = [
  rect(hut.x, W, hut.z, hut.z + BRETHREN.wall),
  rect(hut.x, hut.x + BRETHREN.wall, hut.z, hutDoor.from),
  rect(hut.x, hut.x + BRETHREN.wall, hutDoor.to, D),
];
const HUT_THINGS: Block[] = [
  rect(hut.x + BRETHREN.wall, hut.x + BRETHREN.door.w, hutDoor.to - 0.06, hutDoor.to),
  rect(W - BRETHREN.table.right - BRETHREN.table.w / 2, W, hut.z, D),
];

const BLOCKS: Block[] = [
  ...TABLES.map((t) => ({ t, p: toWorld(t.x, t.y) })).map(({ t, p }) => block(p.x, p.z, SIZES.table.w / 100, SIZES.table.h / 100, t.rotation)),
  ...SEATS.map((s) => ({ s, p: toWorld(s.x, s.y) })).map(({ s, p }) => block(p.x, p.z, s.width / 100, s.height / 100, s.rotation)),
  ...PILLARS.map((p) => toWorld(p.x + p.size / 2, p.y + p.size / 2)).map((p) => block(p.x, p.z, 0.44, 0.44)),
  ...ROOMS.filter((r) => r.open).map((r) => ({ r, p: toWorld(r.x + r.width / 2, r.y + r.height / 2) })).map(({ r, p }) => block(p.x, p.z, r.width / 100, r.height / 100)),
  ...HUT_WALLS,
  ...HUT_THINGS,
  block(TITHE.x, TITHE.z, TITHE.w, TITHE.d),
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

/**
 * Шаг с обходом: если прямо не пройти, человек скользит вдоль препятствия. feet — высота ступней: в прыжке можно
 * оказаться там, куда шагом не подняться. Спуститься можно с любой высоты.
 */
export function move(from: Spot, dx: number, dz: number, feet = floorAt(from)): Spot {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.05));
  let at = from;
  for (let i = 0; i < steps; i++) {
    const [sx, sz] = [dx / steps, dz / steps];
    const next = [0, 0.5, -0.5, 1, -1, 1.35, -1.35]
      .map((a) => ({ x: at.x + (sx * Math.cos(a) - sz * Math.sin(a)) * Math.cos(a), z: at.z + (sx * Math.sin(a) + sz * Math.cos(a)) * Math.cos(a) }))
      .find((p) => free(p) && floorAt(p) - feet <= WALK.climb);
    if (!next) break;
    at = next;
    feet = Math.max(feet, floorAt(at));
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
const facing = (thing: Spot, reach: number) => (at: Spot, yaw: number): boolean => {
  const { far, ahead } = sight(thing, at, yaw);
  return far < reach && ahead > 0.6;
};
/** Человек стоит у выключателей и смотрит в их сторону */
export const atSwitches = facing(SWITCHES, 1.7);
/** То же у ящика для десятины */
export const atTithe = facing(TITHE, 1.7);

export type Chair = Spot & { id: string; yaw: number };
const CHAIRS: Chair[] = SEATS.map((s) => ({ id: s.id, ...toWorld(s.x, s.y), yaw: chairYaw(s) }));

/** Стул, на который человек смотрит с расстояния вытянутой руки; yaw — куда повёрнута голова (0 — к сцене) */
export function chairAhead(at: Spot, yaw: number, vacant: (id: string) => boolean): Chair | null {
  let best: Chair | null = null;
  let least = Infinity;
  for (const c of CHAIRS) {
    const { far, ahead } = sight(c, at, yaw);
    const score = far * (2 - ahead);
    // вплотную хватает и стула сбоку, издалека на него надо смотреть
    if (far > 1.2 || ahead < (far < 0.85 ? -0.1 : 0.55) || score >= least || !vacant(c.id)) continue;
    best = c;
    least = score;
  }
  return best;
}

/** На сколько отодвигается стул, м, и сколько длится вся посадка, с */
const PULL = 0.48;
export const SIT_SECONDS = 1.9;
const ease = (k: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (k - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Посадка за стол, k от 0 до 1: стул отодвигается, человек обходит его сбоку, садится и придвигается к столу.
 * out — на сколько стул отодвинут, sit — насколько человек сел, hold — рука на спинке.
 */
export function sitting(at: Spot, chair: Chair, k: number): Spot & { out: number; sit: number; hold: number } {
  const out = PULL * (ease(k, 0.04, 0.32) - ease(k, 0.78, 1));
  const [bx, bz] = [Math.sin(chair.yaw), Math.cos(chair.yaw)]; // от стола назад
  const [dx, dz] = [at.x - chair.x, at.z - chair.z];
  const [side, behind] = [dx * bz - dz * bx, dx * bx + dz * bz];
  const go = ease(k, 0.24, 0.68);
  // кто стоит за спинкой, отступает вместе со стулом
  const yieldBack = Math.abs(side) < 0.45 && behind > 0 ? Math.max(0, PULL * ease(k, 0.04, 0.32) + 0.42 - behind) : 0;
  const from = { x: at.x + bx * yieldBack, z: at.z + bz * yieldBack };
  const s = side < 0 ? -0.62 : 0.62;
  const by = { x: chair.x + bz * s + bx * 0.3, z: chair.z - bx * s + bz * 0.3 };
  const to = { x: chair.x + bx * out, z: chair.z + bz * out };
  const mix = (q: "x" | "z") => (1 - go) ** 2 * from[q] + 2 * go * (1 - go) * by[q] + go * go * to[q];
  return { x: mix("x"), z: mix("z"), out, sit: ease(k, 0.56, 0.82), hold: ease(k, 0, 0.08) * (1 - ease(k, 0.24, 0.4)) };
}

/** Высокие препятствия: сквозь них камера не смотрит. Столы и стулья ниже её, ими она не ограничена */
const TALL: Block[] = [
  ...PILLARS.map((p) => toWorld(p.x + p.size / 2, p.y + p.size / 2)).map((p) => block(p.x, p.z, 0.5, 0.5)),
  // пульт низкий, камера смотрит поверх него
  ...HUT_WALLS,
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
