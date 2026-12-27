/**
 * Геометрия зала в сантиметрах. Единственное место, где описано расположение столов и стульев.
 * Удобнее всего менять схему в «Редакторе зала» и вставлять сюда его вывод.
 * После изменения числа столов места в БД обновятся при следующей сборке (seed).
 *
 * Нумерация мест за столом (относительно самого стола, до поворота) — по часовой стрелке от верхнего левого стула:
 *   верх 1–3 (слева направо), право 4–6 (сверху вниз),
 *   низ 7–9 (справа налево), лево 10–12 (снизу вверх).
 * Верх и низ — длинные стороны стола.
 */

/** Зал 16,74 × 15 м */
export const HALL = { width: 1674, height: 1500 } as const;

/** Стол 180 × 149 см, стул 49 × 63 см */
export const SIZES = { table: { w: 180, h: 149 }, chair: { w: 49, d: 63 } } as const;
/**
 * Как стулья рисуются на схеме: чуть меньше настоящих и немного отодвинуты от стола,
 * чтобы угловые стулья не налезали друг на друга. Расстановку в редакторе считали
 * с настоящими размерами и стульями, задвинутыми на 25 см.
 */
const CHAIR_TUCK = 0;
const CHAIR_DRAW_SCALE = 0.8;

// Схема из редактора зала (16.12.2026): 13 столов. С 22.12.2026 по 3 стула на сторону: 156 мест
/** Сцена 10,40 × 5,20 м по центру у передней стены */
export const STAGE = { x: 317, y: 0, width: 1040, height: 520 } as const;

/** Стульев по сторонам стола по умолчанию: верх, право, низ, лево */
export const DEFAULT_SIDES = [3, 3, 3, 3] as const;

type TableDef = {
  number: number;
  /** центр стола */
  x: number;
  y: number;
  /** поворот стола по часовой стрелке, в градусах */
  rotation: number;
  /** стульев по сторонам [верх, право, низ, лево]; по умолчанию по 3 */
  seats?: readonly [number, number, number, number];
};

export const TABLES: readonly TableDef[] = [
  { number: 1, x: 145, y: 170, rotation: 90 },
  { number: 2, x: 1510, y: 170, rotation: 90 },
  { number: 3, x: 150, y: 510, rotation: 90 },
  { number: 4, x: 1515, y: 520, rotation: 90 },
  { number: 5, x: 480, y: 800, rotation: 0 },
  { number: 6, x: 830, y: 700, rotation: 0 },
  { number: 7, x: 1180, y: 710, rotation: 90 },
  { number: 8, x: 150, y: 860, rotation: 90 },
  { number: 9, x: 1520, y: 885, rotation: 0 },
  { number: 10, x: 850, y: 1030, rotation: 0 },
  { number: 11, x: 165, y: 1215, rotation: 0 },
  { number: 12, x: 1235, y: 1155, rotation: 0 },
  { number: 13, x: 535, y: 1230, rotation: 0 },
];

/**
 * Колонны 36 × 36 см (левый верхний угол): на 2,60 м внутрь от краёв сцены, между ними 4,49 м.
 * Передние — у кромки сцены, задние — 4,68 м от задней стены.
 */
export const PILLARS = [
  { x: 577, y: 520, size: 36 },
  { x: 1061, y: 520, size: 36 },
  { x: 577, y: 996, size: 36 },
  { x: 1061, y: 996, size: 36 },
] as const;

/** Помещения у задней стены: между ними 1,5 м. open — место за низкой стенкой, без потолка */
export const ROOMS = [
  { name: "Аппаратная", x: 916, y: 1334, width: 320, height: 166, open: true },
  { name: "Мать и дитя", x: 1386, y: 1336, width: 288, height: 164, open: false },
] as const;

export type SeatGeometry = {
  id: string;
  tableNumber: number;
  seatNumber: number;
  x: number; // центр стула (с учётом поворота стола)
  y: number;
  /** размер стула до поворота: вдоль стороны стола × вглубь */
  width: number;
  height: number;
  rotation: number;
};

export function seatId(tableNumber: number, seatNumber: number): string {
  return `T${String(tableNumber).padStart(2, "0")}-S${String(seatNumber).padStart(2, "0")}`;
}

type ChairOffset = { dx: number; dy: number; w: number; h: number };

/** Стулья в системе координат стола, по часовой стрелке от верхнего левого. */
function chairOffsets(sides: readonly number[] = DEFAULT_SIDES): ChairOffset[] {
  const [top, right, bottom, left] = sides;
  const { table, chair } = SIZES;
  const ox = table.w / 2 + chair.d / 2 - CHAIR_TUCK;
  const oy = table.h / 2 + chair.d / 2 - CHAIR_TUCK;
  const steps = (n: number, len: number) => {
    const step = Math.min(chair.w + 12, len / Math.max(n, 1));
    return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * step);
  };
  const cd = chair.d * CHAIR_DRAW_SCALE;
  // ширина стула на схеме: не шире шага, иначе 4 стула на короткой стороне налезут друг на друга
  const cw = (n: number, len: number) => Math.min(chair.w * CHAIR_DRAW_SCALE, Math.min(chair.w + 12, len / Math.max(n, 1)) - 4);
  return [
    ...steps(top, table.w).map((v) => ({ dx: v, dy: -oy, w: cw(top, table.w), h: cd })),
    ...steps(right, table.h).map((v) => ({ dx: ox, dy: v, w: cd, h: cw(right, table.h) })),
    ...steps(bottom, table.w).reverse().map((v) => ({ dx: v, dy: oy, w: cw(bottom, table.w), h: cd })),
    ...steps(left, table.h).reverse().map((v) => ({ dx: -ox, dy: v, w: cd, h: cw(left, table.h) })),
  ];
}

export function rotatePoint(dx: number, dy: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return { dx: dx * Math.cos(a) - dy * Math.sin(a), dy: dx * Math.sin(a) + dy * Math.cos(a) };
}

export const SEATS: readonly SeatGeometry[] = TABLES.flatMap((table) =>
  chairOffsets(table.seats).map((o, i) => {
    const r = rotatePoint(o.dx, o.dy, table.rotation);
    return {
      id: seatId(table.number, i + 1),
      tableNumber: table.number,
      seatNumber: i + 1,
      x: table.x + r.dx,
      y: table.y + r.dy,
      width: o.w,
      height: o.h,
      rotation: table.rotation,
    };
  }),
);

/**
 * Как те же стулья стоят на прогулке: рядами лицом к сцене, как на обычном собрании (фото 27.12.2026).
 * Ряд — две половины по 12 мест по сторонам от прохода: шесть стульев у прохода и шесть у окон. Каждому столу досталась своя
 * половина ряда, поэтому те, кто бронировал места за одним столом, и здесь сидят рядом. На брони это не влияет.
 */
const ROW_Y = [665, 760, 855, 950, 1065, 1160, 1255] as const;
const ROW_SIDES = [
  { side: -1, tables: [1, 3, 5, 8, 10, 11, 13] },
  { side: 1, tables: [2, 4, 6, 7, 9, 12] },
] as const;
const ROW_X = [75, 125, 175, 225, 275, 325, 475, 525, 575, 625, 675, 725] as const;
/** Середина стула в ряду, в порядке SEATS; row — номер половины ряда, спереди назад: слева чётные, справа нечётные */
export const ROW_SEATS: readonly { x: number; y: number; row: number }[] = SEATS.map((s) => {
  const half = ROW_SIDES.findIndex((h) => (h.tables as readonly number[]).includes(s.tableNumber));
  const { side, tables } = ROW_SIDES[half];
  const i = (tables as readonly number[]).indexOf(s.tableNumber);
  return { x: HALL.width / 2 + side * ROW_X[s.seatNumber - 1], y: ROW_Y[i], row: i * 2 + half };
});

export const TOTAL_SEATS = SEATS.length;

const SEAT_IDS = new Set(SEATS.map((s) => s.id));
export function isKnownSeatId(id: string): boolean {
  return SEAT_IDS.has(id);
}
