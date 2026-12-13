/**
 * Геометрия зала. Единственное место, где описано расположение столов и стульев.
 * Чтобы передвинуть стол — поменяйте x/y. После изменения числа мест: npm run db:seed.
 *
 * Нумерация мест за столом — по часовой стрелке от верхнего левого стула:
 *   верх 1–3 (слева направо), право 4–6 (сверху вниз),
 *   низ 7–9 (справа налево), лево 10–12 (снизу вверх).
 */

export const HALL = { width: 1140, height: 1140 } as const;
export const STAGE = { x: 345, y: 0, width: 457, height: 285 } as const;

export const TABLE_SIZE = 126;
export const CHAIR_SIZE = 26;
const CHAIR_GAP = 39; // шаг между стульями вдоль стороны
const CHAIR_OFFSET = 85; // от центра стола до центра стула
export const SEATS_PER_SIDE = 3;
export const SEATS_PER_TABLE = SEATS_PER_SIDE * 4;

export const TABLES = [
  { number: 1, x: 965, y: 137 },
  { number: 2, x: 168, y: 316 },
  { number: 3, x: 430, y: 444 },
  { number: 4, x: 772, y: 431 },
  { number: 5, x: 168, y: 604 },
  { number: 6, x: 583, y: 660 },
  { number: 7, x: 965, y: 620 },
  { number: 8, x: 351, y: 823 },
  { number: 9, x: 776, y: 832 },
  { number: 10, x: 145, y: 996 },
  { number: 11, x: 567, y: 1012 },
  { number: 12, x: 988, y: 1012 },
] as const;

export type SeatGeometry = {
  id: string;
  tableNumber: number;
  seatNumber: number;
  x: number; // центр стула
  y: number;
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

export const SEATS: readonly SeatGeometry[] = TABLES.flatMap((table) =>
  OFFSETS.map((o, i) => ({
    id: seatId(table.number, i + 1),
    tableNumber: table.number,
    seatNumber: i + 1,
    x: table.x + o.dx,
    y: table.y + o.dy,
  })),
);

export const TOTAL_SEATS = SEATS.length;

const SEAT_IDS = new Set(SEATS.map((s) => s.id));
export function isKnownSeatId(id: string): boolean {
  return SEAT_IDS.has(id);
}
