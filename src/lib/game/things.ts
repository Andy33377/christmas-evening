import { STAGE } from "../hall-layout";
import { CORRIDOR, toWorld, VENUE } from "../venue";
import { sight, type Spot } from "../walk";
import { GIFTS, seedOf, STAR_PARTS, type Deed } from "./rules";

/** Вещи в зале, с которыми можно что-то сделать. Места в метрах сцены, предметы — как в build_venue.py и build_corridor.py */
export type ThingId = "piano" | "bible" | "verse" | "order" | "slides" | "lights" | "gifts" | "manger" | "lost" | "photo" | (typeof STAR_PARTS)[number];
export type Thing = Spot & { id: ThingId; /** высота над полом зала: сюда тянется рука */ y: number; reach: number; label: string };

const stage = toWorld(STAGE.x + STAGE.width / 2, STAGE.y + STAGE.height / 2);
const back = stage.z - STAGE.height / 200;
const S = VENUE.stageHeight;

/** Экраны на задней стене: левый — слайды, правый — события по порядку */
export const SCREENS = { w: 1.46, h: 0.8, y: 2.36, z: back + 0.105, left: stage.x - 6.15, right: stage.x + 6.15 };
/** Где висит собранная звезда: над яслями, сбоку от креста */
export const STAR_AT = { x: stage.x - 1.12, y: 2.62, z: back + 1.35 };

const PARTS: Record<(typeof STAR_PARTS)[number], [number, number, number]> = {
  star1: [-2.42, 1.15, 2.93], // за колонной
  star2: [-5, S + 0.45, -5.4], // между роялем и стеной
  star3: [7.75, 0.98, 6.3], // стол в братской
  star4: [CORRIDOR.x1 - 0.3, 0.75, 9.7], // скамья в коридоре
  star5: [8.1, 0.95, -0.5], // у окна
};
/** Куда могла упасть варежка */
export const LOST_SPOTS: Spot[] = [
  { x: -8.05, z: -0.5 }, { x: -5.1, z: -6.8 }, { x: 8, z: 3.3 }, { x: -1.4, z: 6.8 }, { x: 5.7, z: -6.5 }, { x: -8, z: 6.4 }, { x: -2, z: -1.5 }, { x: 7.7, z: -3.9 }, { x: -4.4, z: 1.6 },
];
export const lostSpot = (day: string): Spot => LOST_SPOTS[seedOf(`lost:${day}`) % LOST_SPOTS.length];

/** Бубенцы на время: сколько секунд, где висят и с какого расстояния собираются */
export const RACE = {
  seconds: 60,
  y: 1.1,
  reach: 0.65,
  bells: [
    { x: -4.6, z: 6.6 }, { x: 0.4, z: 6.4 }, { x: 7.6, z: 4.6 }, { x: 6, z: -1.5 }, { x: 3, z: -3.4 }, { x: -2, z: -3.7 }, { x: -5, z: -1.9 }, { x: -5.4, z: 2.6 },
  ] as Spot[],
};

/** Фотозона с бархатом: где стоит ткань */
export const BOOTH: Spot = { x: CORRIDOR.x0 + CORRIDOR.photo.off, z: CORRIDOR.photo.z };
/** Снимок сделан у фотозоны: человек рядом, и камера смотрит в её сторону. look — куда смотрит камера */
export const atBooth = (at: Spot, look: Spot) => Math.hypot(at.x - BOOTH.x, at.z - BOOTH.z) < 2.6 && look.x < -0.5;

const FIXED: Thing[] = [
  { id: "piano", x: stage.x - 3.85, z: stage.z + 1.3, y: S + 0.75, reach: 1.6, label: "Играть" },
  { id: "bible", x: stage.x + 4.23, z: stage.z + 0.59, y: S + 0.8, reach: 1.5, label: "Читать" },
  { id: "verse", x: stage.x, z: stage.z + STAGE.height / 200 - 0.42, y: S + 1.1, reach: 1.1, label: "Собрать стих" },
  { id: "slides", x: SCREENS.left, z: SCREENS.z, y: SCREENS.y - 0.4, reach: 2.6, label: "Слайд" },
  { id: "order", x: SCREENS.right, z: SCREENS.z, y: SCREENS.y - 0.4, reach: 2.6, label: "События" },
  { id: "lights", x: stage.x - 2.05, z: back + 1.25, y: S + 1.1, reach: 2.3, label: "Огоньки" },
  { id: "gifts", x: stage.x + 2.06, z: back + 1.7, y: S + 0.4, reach: 2.1, label: "Подарок" },
  { id: "manger", x: stage.x, z: back + 1.67, y: S + 0.7, reach: 1.9, label: "Ясли" },
  { id: "photo", x: BOOTH.x, z: BOOTH.z, y: 1.2, reach: 2.2, label: "Фото" },
  ...STAR_PARTS.map((id) => ({ id, x: PARTS[id][0], y: PARTS[id][1], z: PARTS[id][2], reach: 1.4, label: "Взять" })),
];
/** Все вещи этого дня */
export const thingsFor = (day: string): Thing[] => [...FIXED, { id: "lost", ...lostSpot(day), y: 0.3, reach: 1.4, label: "Поднять" }];

/** Вещь, на которую человек смотрит с расстояния, откуда до неё можно дотянуться */
export function thingAhead(things: readonly Thing[], at: Spot, yaw: number, here: (id: ThingId) => boolean): Thing | null {
  let [best, least]: [Thing | null, number] = [null, Infinity];
  for (const t of things) {
    const { far, ahead } = sight(t, at, yaw);
    const score = far * (2 - ahead);
    if (far > t.reach || ahead < (far < 0.7 ? 0.2 : 0.62) || score >= least || !here(t.id)) continue;
    [best, least] = [t, score];
  }
  return best;
}

export const isPart = (id: ThingId): id is (typeof STAR_PARTS)[number] => (STAR_PARTS as readonly string[]).includes(id);
/** Первый ещё не открытый подарок; null — открыты все */
export const nextGift = (done: ReadonlySet<string>): Deed | null => GIFTS.find((g) => !done.has(g)) ?? null;

/** Зеркало в коридоре: секрет открывается, когда человек в него посмотрел */
export const MIRROR: Spot = { x: CORRIDOR.x1, z: 7.5 + CORRIDOR.wall + CORRIDOR.mirror.z };
