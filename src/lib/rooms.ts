import annex from "./rooms/annex.json";
import back from "./rooms/back.json";
import cellar from "./rooms/cellar.json";
import classes from "./rooms/classes.json";
import corridor from "./rooms/corridor.json";
import entry from "./rooms/entry.json";
import garden from "./rooms/garden.json";
import ground from "./rooms/ground.json";
import hall from "./rooms/hall.json";
import yard from "./rooms/yard.json";

/**
 * Помещения церкви. Планы пишут скрипты Blender вместе с моделями (scripts/blender/rooms_*.py), руками их не правят:
 * стены, мебель, двери, выключатели и стулья в приложении стоят ровно там, где их видно. Метры сцены, см. venue.ts.
 */
export type Box = { x0: number; x1: number; z0: number; z1: number };
/** y0…y1 — пол, c — потолок */
export type PlanZone = Box & { y0: number; y1: number; c: number };
/** shut и open — поворот створки, on — открыта ли она сначала; створки одной двери связаны через pair */
export type PlanDoor = { id: string; x: number; y: number; z: number; w: number; h: number; shut: number; open: number; on: number; pair?: string };
export type PlanSwitch = { x: number; y: number; z: number; yaw: number; rooms: string[] };
/** yaw 0 — сиденьем к +z */
export type PlanChair = { kind: string; x: number; y: number; z: number; yaw: number; w: number; d: number };
export type PlanRoom = Box & { name: string; y: number; h: number };
export type Plan = {
  zones: PlanZone[];
  floors: (Box & { y: number })[];
  blocks: { x: number; z: number; w: number; d: number; deg: number; y: number; tall?: number }[];
  rooms: PlanRoom[];
  doors: PlanDoor[];
  switches: PlanSwitch[];
  chairs: PlanChair[];
  /** lamp — фонарь на улице, fire — костёр, smoke — труба с дымом, seat — место на лавке или диване, pc — компьютер, broom — где стоит метла */
  spots: { kind: string; x: number; y: number; z: number; yaw: number }[];
  hash: string;
};

/** Части церкви: каждая — свой файл модели. Зал загружен всегда, остальные приходят по очереди, пока человек гуляет */
export const PLANS = { hall, corridor, ground, annex, entry, yard, back, cellar, classes, garden } as unknown as Record<Part, Plan>;
export type Part = "hall" | "corridor" | "ground" | "annex" | "entry" | "yard" | "back" | "cellar" | "classes" | "garden";
export const PARTS: Part[] = ["hall", "corridor", "ground", "annex", "entry", "yard", "cellar", "classes", "back", "garden"];
/** Под открытым небом */
export const outdoors = (part: Part) => part === "yard" || part === "back" || part === "garden";

export type Room = PlanRoom & { part: Part };
export const PLACES: Room[] = PARTS.flatMap((part) => PLANS[part].rooms.map((r) => ({ ...r, part })));
/** Названия комнат, где есть свой свет; у лестницы два объёма и один свет */
export const LIGHTS: string[] = [...new Set(PLACES.map((r) => r.name))];

/** Проёмы между частями: через них одна видна из другой. Середина, полуразмер и дверь, если она там есть */
export type Link = { parts: [Part, Part]; x: number; y: number; z: number; r: number; door?: string; /** под открытым небом: видно поверх оград, стены между частями не считаем; far — дальше стольких метров вторую часть не рисуем */ far?: number };
export const LINKS: Link[] = [
  { parts: ["hall", "corridor"], x: -4.65, y: 1.1, z: 7.65, r: 1.4, door: "corridor.hall" },
  { parts: ["hall", "ground"], x: 5, y: 1.1, z: 7.65, r: 1.3, door: "ground.hall" },
  { parts: ["hall", "annex"], x: 4.6, y: 1.4, z: -7.65, r: 1.3, door: "annex.stage" },
  { parts: ["corridor", "ground"], x: -3.1, y: 1.1, z: 8.5, r: 1.3, door: "ground.dining" },
  { parts: ["corridor", "entry"], x: -6.7, y: 1.1, z: 10.05, r: 1.4, door: "entry.corridor" },
  { parts: ["entry", "yard"], x: -8.8, y: 1.1, z: 10, r: 1.5, door: "entry.entry" },
  // двор и участок за церковью видны друг из друга, а сама церковь снаружи нарисована в модели двора
  { parts: ["yard", "back"], x: 0, y: 2, z: 27, r: 17, far: 44 },
  { parts: ["yard", "back"], x: 21, y: 2, z: -5, r: 15, far: 40 },
  { parts: ["back", "yard"], x: 0, y: 3, z: 4, r: 14, far: 60 },
  { parts: ["back", "yard"], x: -14, y: 2, z: 8, r: 18, far: 60 },
  { parts: ["back", "yard"], x: 15, y: 2, z: -24, r: 16, far: 60 },
  // Рождественский сад за каменной стеной: поверх неё видны ёлка и крыша церкви
  { parts: ["back", "garden"], x: 0, y: 3, z: 54, r: 26, far: 70 },
  { parts: ["garden", "back"], x: 3, y: 2, z: 28, r: 24, far: 90 },
  { parts: ["garden", "yard"], x: 0, y: 3, z: 6, r: 18, far: 90 },
  { parts: ["ground", "cellar"], x: 7, y: -1.6, z: 9.9, r: 2.4 },
  { parts: ["cellar", "classes"], x: 0.8, y: -1.7, z: 7.9, r: 1.3 },
];

/**
 * В каком порядке приходят модели. Часть открывается, когда готово всё, что из неё видно: сначала дальние комнаты, потом
 * ближние, иначе за дверью была бы пустота. Не загрузилась одна — закрыты и те, что за ней следуют в цепочке.
 */
export const CHAINS: Exclude<Part, "hall" | "corridor">[][] = [["annex"], ["garden", "back", "yard", "entry"], ["classes", "cellar", "ground"]];
