import { HALL, PILLARS, ROOMS, ROW_SEATS, SEATS, SIZES, STAGE, TABLES, rotatePoint, type SeatGeometry } from "./hall-layout";

/**
 * Параметры 3D-зала, которых нет на плане. Оценены по фотографии зала (масштаб — расстояние 4,49 м между колоннами),
 * рулеткой не проверены. После замеров поставить confirmed: true — исчезнет пометка «Ориентировочный вид».
 * Столы, стулья, сцена, колонны и комнаты берутся из hall-layout.ts и здесь не дублируются.
 */
export const VENUE = {
  confirmed: false,
  wallHeight: 3.5,
  stageHeight: 0.4,
  /** верхняя ступень сцены у задней стены: крест, ясли, ёлки */
  stageUpper: { width: 7.2, depth: 2.5, height: 0.22 },
  tableHeight: 0.75,
  /** высота глаз сидящего человека */
  eyeHeight: 1.2,
} as const;

/**
 * Коридор за задней стеной зала и окна справа, в метрах сцены. Плана ещё нет: размеры сняты с фотографий 22.12.2026
 * (масштаб — дверь и плитка 60 см). После изменения: npm run venue:build и npm run corridor:build.
 */
export const CORRIDOR = {
  /** двустворчатая дверь из зала: середина проёма, ширина, высота */
  door: { x: -4.65, w: 1.3, h: 2.15 },
  /** стена между залом и коридором */
  wall: 0.3,
  x0: -6.55,
  x1: -3.25,
  length: 6.4,
  height: 3.05,
  /** арка в дальнем конце, по оси двери; за ней площадка перед туалетом */
  arch: { w: 1.7, h: 2.3, wall: 0.35 },
  lobby: { x0: -5.95, x1: -3.55, length: 2.2 },
  /** другие двери коридора, метры от стены зала: двойная — в тамбур, одинарная — в столовую */
  entry: { from: 1.55, to: 2.95 },
  side: { from: 0.3, to: 1.12 },
  /** зеркало в еловой раме: место у правой по ходу стены выбрано условно */
  mirror: { z: 4.1, w: 1.05, h: 1.92 },
  /** фотозона с бордовым бархатом напротив зеркала: z — середина в метрах сцены, off — на сколько стоит от стены */
  photo: { z: 11.76, off: 0.4 },
} as const;
/**
 * Потолочные светильники (как panels в build_venue.py) и три выключателя: полоска стены между операторской и выходом.
 * Ряды перечислены так, как их видит человек лицом к выключателям: левая клавиша — ряд слева от него.
 */
export const LAMPS = {
  rows: { first: -5.7, step: 2.75, count: 5 },
  groups: [
    { name: "Слева", columns: [4.3, 6.9] },
    { name: "Середина", columns: [0] },
    { name: "Справа", columns: [-4.3, -6.9] },
  ],
} as const;
/** gap — ширина одной клавиши */
export const SWITCHES = { x: 4.27, y: 1.35, z: HALL.height / 200, gap: 0.09 } as const;
/**
 * Комната матери и ребёнка в углу зала (фото 22, 23): дверь и окно в боковой стене, метры от передней стены комнаты.
 * wall — толщина стен.
 */
export const NURSERY = { wall: 0.1, door: { from: 0.16, to: 0.96 }, window: { from: 1.06, to: 1.5 } } as const;
/** Ящик для десятины у задней стены, справа от двери в коридор, если выходить из зала. Размеры в метрах */
export const TITHE = { x: -5.8, z: HALL.height / 200 - 0.24, w: 0.38, d: 0.3, h: 1.08 } as const;
/** Стол регистрации в коридоре, у стены за гардеробом: есть только на прогулке, в модели его нет. Стоит лицом в коридор */
export const REGISTER = { x: -6.2, z: 12.94, w: 0.5, d: 0.74, h: 0.76 } as const;
export const WINDOWS_RIGHT = [-5.8, -2.3, 1.2, 4.7] as const;

/** Сантиметры плана → метры сцены; центр зала в начале координат, сцена в сторону −Z. */
export const toWorld = (x: number, y: number) => ({ x: (x - HALL.width / 2) / 100, z: (y - HALL.height / 2) / 100 });

export const STAGE_FOCUS = { ...toWorld(STAGE.x + STAGE.width / 2, STAGE.y + STAGE.height * 0.25), y: VENUE.stageHeight + 1.2 };

/** Поворот стула вокруг вертикали так, чтобы сидящий смотрел на свой стол (0 — смотрит в −Z). */
export function chairYaw(seat: SeatGeometry): number {
  const t = TABLES.find((x) => x.number === seat.tableNumber)!;
  const local = rotatePoint(seat.x - t.x, seat.y - t.y, -t.rotation);
  // сторона стола, за которой стоит стул: верх/низ — длинные стороны, право/лево — короткие
  const side = Math.abs(local.dy) > SIZES.table.h / 2 ? (local.dy < 0 ? 180 : 0) : local.dx > 0 ? -90 : 90;
  return (-(side + t.rotation) * Math.PI) / 180;
}

/** Прибор напротив стула: в 17 см от края стола, у углов чуть сдвинут к середине, чтобы соседи не сталкивались. */
export function settingPose(seat: SeatGeometry): { x: number; z: number; yaw: number } {
  const t = TABLES.find((x) => x.number === seat.tableNumber)!;
  const local = rotatePoint(seat.x - t.x, seat.y - t.y, -t.rotation);
  const long = Math.abs(local.dy) > SIZES.table.h / 2;
  const at = long
    ? { dx: local.dx * 0.81, dy: Math.sign(local.dy) * (SIZES.table.h / 2 - 17) }
    : { dx: Math.sign(local.dx) * (SIZES.table.w / 2 - 17), dy: local.dy * 0.74 };
  const back = rotatePoint(at.dx, at.dy, t.rotation);
  return { ...toWorld(t.x + back.dx, t.y + back.dy), yaw: chairYaw(seat) };
}

export const seatById = new Map(SEATS.map((s) => [s.id, s]));

/** Всё, что нужно модели зала, в метрах сцены. Из этого же объекта строится venue-layout.json для Blender. */
export function venueLayout() {
  const rect = (r: { x: number; y: number; width: number; height: number }) => ({ ...toWorld(r.x + r.width / 2, r.y + r.height / 2), w: r.width / 100, d: r.height / 100 });
  return {
    hall: { w: HALL.width / 100, d: HALL.height / 100, h: VENUE.wallHeight },
    stage: { ...rect(STAGE), h: VENUE.stageHeight, upper: { w: VENUE.stageUpper.width, d: VENUE.stageUpper.depth, h: VENUE.stageUpper.height } },
    pillars: PILLARS.map((p) => rect({ x: p.x, y: p.y, width: p.size, height: p.size })),
    rooms: ROOMS.map((r) => rect(r)),
    nursery: NURSERY,
    table: { w: SIZES.table.w / 100, d: SIZES.table.h / 100, h: VENUE.tableHeight },
    tables: TABLES.map((t) => ({ number: t.number, ...toWorld(t.x, t.y), yaw: (-t.rotation * Math.PI) / 180 })),
    seats: SEATS.map((s) => ({ id: s.id, ...toWorld(s.x, s.y), yaw: chairYaw(s) })),
    settings: SEATS.map(settingPose),
    rows: ROW_SEATS.map((s) => toWorld(s.x, s.y)),
  };
}

/** Отпечаток расстановки. Запечённая модель с другим отпечатком не используется: в ней тени и столы на старых местах. */
export const layoutHash = () => fingerprint(venueLayout());
/** То же для коридора: по модели других размеров ходить нельзя. */
export const corridorHash = () => fingerprint(CORRIDOR);

function fingerprint(what: object): string {
  let h = 0x811c9dc5;
  for (const c of JSON.stringify(what, (_, v) => (typeof v === "number" ? Math.round(v * 1000) : v))) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}
