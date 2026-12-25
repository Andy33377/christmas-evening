import { SEATS } from "@/lib/hall-layout";
import type { Deed } from "./rules";

/** Задания, которые не сделать одному. Кто где стоит и сидит, телефон и так знает из общей прогулки, сервер для этого не нужен */
export type Guest = { x: number; z: number; feet: number; /** сложены ли ладони, от 0 до 1 */ pray: number; /** номер стула или −1 */ seat: number };
export const TOGETHER = { prayers: 3, near: 5, table: 4, holdMs: 3000 } as const;
/** Бубенцы вместе: те же восемь, но времени вдвое меньше, чем одному. Номера общих вещей: начало игры и сами бубенцы */
export const RUSH = { seconds: 30, start: 910, bell: 911 } as const;

const tableOf = (seat: number) => SEATS[seat]?.tableNumber;

/** Что человек делает вместе с другими прямо сейчас */
export function togetherNow(me: Guest, others: readonly Guest[]): Deed[] {
  const now: Deed[] = [];
  const praying = others.filter((o) => o.pray > 0.5 && Math.hypot(o.x - me.x, o.z - me.z) < TOGETHER.near && Math.abs(o.feet - me.feet) < 1.5);
  if (me.pray > 0.5 && praying.length + 1 >= TOGETHER.prayers) now.push("tpray");
  const table = tableOf(me.seat);
  if (table !== undefined && others.filter((o) => tableOf(o.seat) === table).length + 1 >= TOGETHER.table) now.push("ttable");
  return now;
}
