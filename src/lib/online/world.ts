import { LIGHTS } from "@/lib/rooms";
import { DOORS, doorOpen, LOOSE, partAt, setDoor, type Loose } from "@/lib/walk";
import { down, up } from "./protocol";

/**
 * Общие вещи церкви и их номера в сообщениях. Сервер прогулки не знает планов: он только помнит, что под каким номером, поэтому
 * порядок дверей, комнат и стульев у всех телефонов должен быть одним — он берётся из планов сайта.
 */
const ROOMS = 500;
/** Экран со слайдами и праздничные огни */
export const SLIDE = 900;
export const PARTY = 901;
/** Музыка; 910–918 — бубенцы командой (lib/game/together.ts) */
export const MUSIC = 902;

export type Flag = { key: number; read(): number; write(value: number): void; /** дверь: где она, чтобы слышать её скрип */ door?: (typeof DOORS)[number] };
const all = [...new Map(DOORS.map((d) => [d.key, d])).values()];
/** Номера у телефонов с прошлой версией сайта должны остаться прежними, поэтому новые двери встают в конец */
const late = (d: (typeof all)[number]) => d.key === "yard.lot" || d.part === "back";
const last = (d: (typeof all)[number]) => d.key === "back.corner";
const doors = [...all.filter((d) => !late(d)), ...all.filter((d) => late(d) && !last(d)), ...all.filter(last)];
export const doorFlags: Flag[] = doors.map((door, key) => ({
  key,
  door,
  // 2 — захлопывают с размаху
  read: () => (doorOpen(door.key) ? 1 : door.slam ? 2 : 0),
  write: (v) => setDoor(door.key, v === 1, v === 2),
}));
export const roomFlags = (lights: { on(name: string): boolean; set(name: string, yes: boolean): void }): Flag[] =>
  LIGHTS.map((name, i) => ({ key: ROOMS + i, read: () => (lights.on(name) ? 1 : 0), write: (v) => lights.set(name, v !== 0) }));

const numbers = new Map(LOOSE.map((c, i) => [c, i]));
export const chairNumber = (c: Loose) => numbers.get(c)!;
type Place = Pick<Loose, "x" | "z" | "y" | "yaw">;
/** Стул целыми числами: сантиметры и сотые радиана. Последнее число сервер ждёт по старой памяти: раньше стулья падали */
export const packChair = (c: Loose): number[] => [chairNumber(c), Math.round(c.x * 100), Math.round(c.z * 100), Math.round(up(c.y) * 100), Math.round(Math.atan2(Math.sin(c.yaw), Math.cos(c.yaw)) * 100), 0];
/** Где стоит стул; без координат или почти на своём месте — ровно на нём, чтобы от округления ряды не съезжали */
export function unpackChair(c: Loose, [x, z, y, yaw]: number[]): Place {
  if (x === undefined) return c.home;
  // стул мог оказаться за дверью, в чужой комнате: там его не видно
  const p = { x: x / 100, z: z / 100, y: down(y / 100), yaw: yaw / 100 };
  if (partAt(p, p.y) !== c.part && partAt(c.home, c.home.y) === c.part) return c.home;
  return Math.hypot(p.x - c.home.x, p.z - c.home.z) < 0.012 && Math.abs(Math.sin((p.yaw - c.home.yaw) / 2)) < 0.006 && Math.abs(p.y - c.home.y) < 0.02 ? c.home : p;
}
