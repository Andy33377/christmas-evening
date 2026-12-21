import { HALL, SEATS, SIZES, STAGE, TABLES, rotatePoint, type SeatGeometry } from "./hall-layout";

/**
 * Параметры 3D-зала, которых нет на плане. ПРЕДВАРИТЕЛЬНЫЕ: подобраны без фотографий и замеров —
 * уточнить и поставить confirmed: true (тогда исчезнет пометка «Ориентировочный вид»).
 * Столы, стулья, сцена, колонны и комнаты берутся из hall-layout.ts и здесь не дублируются.
 */
export const VENUE = {
  confirmed: false,
  wallHeight: 4.2,
  stageHeight: 0.6,
  tableHeight: 0.75,
  /** высота глаз сидящего человека */
  eyeHeight: 1.2,
} as const;

/** Сантиметры плана → метры сцены; центр зала в начале координат, сцена в сторону −Z. */
export const toWorld = (x: number, y: number) => ({ x: (x - HALL.width / 2) / 100, z: (y - HALL.height / 2) / 100 });

export const STAGE_FOCUS = { ...toWorld(STAGE.x + STAGE.width / 2, STAGE.y + STAGE.height * 0.35), y: VENUE.stageHeight + 1.3 };

/** Поворот стула вокруг вертикали так, чтобы сидящий смотрел на свой стол (0 — смотрит в −Z). */
export function chairYaw(seat: SeatGeometry): number {
  const t = TABLES.find((x) => x.number === seat.tableNumber)!;
  const local = rotatePoint(seat.x - t.x, seat.y - t.y, -t.rotation);
  // сторона стола, за которой стоит стул: верх/низ — длинные стороны, право/лево — короткие
  const side = Math.abs(local.dy) > SIZES.table.h / 2 ? (local.dy < 0 ? 180 : 0) : local.dx > 0 ? -90 : 90;
  return (-(side + t.rotation) * Math.PI) / 180;
}

export const seatById = new Map(SEATS.map((s) => [s.id, s]));
