import type { Spot } from "../walk";

/**
 * Камера из студии Эдика: её берут со стола в инвентарь, ходят с ней и снимают короткие записи. Камер на всех четыре,
 * записей у человека пять. Всё снятое остаётся в телефоне. Как это выглядит — components/camcorder.ts.
 */
/** Где на белом столе лежат камеры; feet — пол студии, y — высота над ним */
export const CAMERAS: readonly (Spot & { feet: number; y: number; yaw: number })[] = [
  { x: -3.72, z: 10.0, feet: -2.7, y: 0.797, yaw: -1.9 },
  { x: -3.72, z: 10.28, feet: -2.7, y: 0.797, yaw: -1.4 },
  { x: -3.72, z: 11.06, feet: -2.7, y: 0.797, yaw: -1.75 },
  { x: -3.72, z: 11.34, feet: -2.7, y: 0.797, yaw: -1.3 },
];
/** С какого расстояния их берут и возвращают, м */
export const TABLE_REACH = 1.25;

export const FILM = {
  /** столько записей помещается; чтобы снять ещё, лишнюю удаляют */
  clips: 5,
  seconds: 8,
  /** кадров в секунду: чаще телефону тяжело, реже видны рывки */
  fps: 5,
  /** кадры записи лежат рядами на одной картинке */
  w: 224, h: 126, cols: 5,
  /** столько секунд нужно держать место в кадре */
  hold: 2,
  far: 7.5,
} as const;
export const FRAMES = FILM.seconds * FILM.fps;

type Point = { x: number; y: number; z: number };
/** Место близко к середине кадра и не слишком далеко; look — единичный вектор взгляда */
export function inShot(eye: Point, look: Point, at: Point): boolean {
  const [dx, dy, dz] = [at.x - eye.x, at.y - eye.y, at.z - eye.z];
  const far = Math.hypot(dx, dy, dz);
  return far < FILM.far && far > 0.3 && (dx * look.x + dy * look.y + dz * look.z) / far > 0.95;
}

/** Номера камер среди общих вещей прогулки. Значение: 0 — лежит на столе, иначе у кого она и в руке ли */
export const CAMERA_FLAG = 920;
const HAND = 50;
export const cameraMark = (id: number, hand: boolean) => (id % 49) + 1 + (hand ? HAND : 0);
/** У кого камера. Человек ушёл, не вернув её, — она снова на столе */
export function holderOf(value: number | null | undefined, here: Iterable<number>): { id: number; hand: boolean } | null {
  if (!value) return null;
  const hand = value > HAND;
  for (const id of here) if (cameraMark(id, hand) === value) return { id, hand };
  return null;
}
