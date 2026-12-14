/**
 * Геометрия зала. Единственное место, где описано расположение столов и стульев.
 * Удобнее всего менять схему в «Редакторе зала» и вставлять сюда его вывод.
 * После изменения числа столов места в БД обновятся при следующей сборке (seed).
 *
 * Нумерация мест за столом (относительно самого стола, до поворота) — по часовой стрелке от верхнего левого стула:
 *   верх 1–3 (слева направо), право 4–6 (сверху вниз),
 *   низ 7–9 (справа налево), лево 10–12 (снизу вверх).
 */

export const HALL = { width: 1140, height: 1140 } as const;

// Схема из редактора зала (14.12.2026): 13 столов, 156 мест, 4 столба
export const STAGE = { x: 335, y: 0, width: 497, height: 267 } as const;

export const TABLE_SIZE = 126;
export const CHAIR_SIZE = 26;
const CHAIR_GAP = 39; // шаг между стульями вдоль стороны
const CHAIR_OFFSET = 85; // от центра стола до центра стула
export const SEATS_PER_SIDE = 3;
export const SEATS_PER_TABLE = SEATS_PER_SIDE * 4;

/** rotation — поворот стола по часовой стрелке, в градусах */
export const TABLES = [
  { number: 1, x: 145, y: 185, rotation: 40 },
  { number: 2, x: 150, y: 450, rotation: 45 },
  { number: 3, x: 145, y: 695, rotation: 45 },
  { number: 4, x: 160, y: 965, rotation: 40 },
  { number: 5, x: 400, y: 465, rotation: 40 },
  { number: 6, x: 660, y: 415, rotation: 40 },
  { number: 7, x: 575, y: 665, rotation: 45 },
  { number: 8, x: 405, y: 860, rotation: 40 },
  { number: 9, x: 645, y: 935, rotation: 35 },
  { number: 10, x: 905, y: 900, rotation: 40 },
  { number: 11, x: 1005, y: 675, rotation: 45 },
  { number: 12, x: 915, y: 435, rotation: 40 },
  { number: 13, x: 985, y: 180, rotation: 40 },
] as const;

/** Столбы зала: левый верхний угол, квадрат PILLAR_SIZE × PILLAR_SIZE */
export const PILLAR_SIZE = 65;
export const PILLARS = [
  { x: 325, y: 650 },
  { x: 780, y: 650 },
  { x: 325, y: 260 },
  { x: 780, y: 260 },
] as const;

export type SeatGeometry = {
  id: string;
  tableNumber: number;
  seatNumber: number;
  x: number; // центр стула (с учётом поворота стола)
  y: number;
  rotation: number;
};

export function seatId(tableNumber: number, seatNumber: number): string {
  return `T${String(tableNumber).padStart(2, "0")}-S${String(seatNumber).padStart(2, "0")}`;
}

function chairOffsets(): { dx: number; dy: number }[] {
  const steps = Array.from({ length: SEATS_PER_SIDE }, (_, i) => (i - (SEATS_PER_SIDE - 1) / 2) * CHAIR_GAP);
  const top = steps.map((s) => ({ dx: s, dy: -CHAIR_OFFSET }));
  const right = steps.map((s) => ({ dx: CHAIR_OFFSET, dy: s }));
  const bottom = [...steps].reverse().map((s) => ({ dx: s, dy: CHAIR_OFFSET }));
  const left = [...steps].reverse().map((s) => ({ dx: -CHAIR_OFFSET, dy: s }));
  return [...top, ...right, ...bottom, ...left];
}

const OFFSETS = chairOffsets();

export function rotatePoint(dx: number, dy: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return { dx: dx * Math.cos(a) - dy * Math.sin(a), dy: dx * Math.sin(a) + dy * Math.cos(a) };
}

export const SEATS: readonly SeatGeometry[] = TABLES.flatMap((table) =>
  OFFSETS.map((o, i) => {
    const r = rotatePoint(o.dx, o.dy, table.rotation);
    return {
      id: seatId(table.number, i + 1),
      tableNumber: table.number,
      seatNumber: i + 1,
      x: table.x + r.dx,
      y: table.y + r.dy,
      rotation: table.rotation,
    };
  }),
);

export const TOTAL_SEATS = SEATS.length;

const SEAT_IDS = new Set(SEATS.map((s) => s.id));
export function isKnownSeatId(id: string): boolean {
  return SEAT_IDS.has(id);
}
