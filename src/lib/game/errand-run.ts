import type { Spot } from "../walk";
import { ERRANDS, errandOf, isNpc, type Bay, type Errand, type Npc, type Place, type PropId, type Step } from "./errands";
import { PRICES, type Deed } from "./rules";

/** Как идёт поручение: какой шаг, что осталось обойти, что в руках и что уже поставлено */
export type Run = { errand: Errand; step: number; /** номера мест этого шага, где ещё не были */ left: readonly number[]; carry: PropId | null; placed: readonly { prop: PropId; at: Place }[] };
/** Место или человек, к которому ведёт указатель */
export type Goal = { i: number; at: Place | Npc };

const placesOf = (s: Step): (Place | Npc)[] => (s.kind === "use" || s.kind === "ride" || s.kind === "film" ? s.at : [s.at]);
const from = (errand: Errand, step: number) => placesOf(errand.steps[step]).map((_, i) => i);

export const begin = (id: Deed): Run | null => {
  const errand = errandOf(id);
  return errand ? { errand, step: 0, left: from(errand, 0), carry: null, placed: [] } : null;
};
export const stepOf = (run: Run): Step => run.errand.steps[run.step];
export const goals = (run: Run): Goal[] => {
  const all = placesOf(stepOf(run));
  return run.left.map((i) => ({ i, at: all[i] }));
};
/** Сделано последнее, что оставалось: за этим сразу идёт награда */
export const last = (run: Run) => run.step === run.errand.steps.length - 1 && run.left.length === 1;

/** Место i этого шага готово. null — поручение выполнено */
export function advance(run: Run, i: number): Run | null {
  const step = stepOf(run);
  if (!run.left.includes(i)) return run;
  const at = placesOf(step)[i];
  const left = run.left.filter((k) => k !== i);
  const leaves = step.kind === "use" || step.kind === "give" ? step.leaves : undefined;
  const placed = leaves && !isNpc(at) ? [...run.placed, { prop: leaves, at }] : run.placed;
  if (left.length) return { ...run, left, placed };
  const next = run.step + 1;
  if (next >= run.errand.steps.length) return null;
  // ведро с песком остаётся в руках, пока посыпают; после дела руки свободны
  const carry = step.kind === "take" ? step.prop : step.kind === "talk" ? run.carry : null;
  return { errand: run.errand, step: next, left: from(run.errand, next), carry, placed };
}

/** Что лежит на своих местах и ждёт: вещь этого шага */
export function waiting(run: Run): { prop: PropId; at: Place }[] {
  const s = stepOf(run);
  if (s.kind === "take") return [{ prop: s.prop, at: s.at }];
  return s.kind === "use" && s.prop ? run.left.map((i) => ({ prop: s.prop!, at: s.at[i] })) : [];
}
/** Идёт ли кто-то следом и едет ли пассажиром */
export const follower = (run: Run | null): Npc | null => {
  const s = run && stepOf(run);
  return s?.kind === "lead" ? s.who : null;
};
export const passenger = (run: Run | null): Npc | null => {
  const s = run && stepOf(run);
  return (s?.kind === "ride" && s.who) || null;
};

/** Что может попросить этот человек, если к нему просто подойти */
export const asksFor = (who: Npc, done: ReadonlySet<string>): Errand | null => ERRANDS.find((e) => !done.has(e.id) && e.steps[0].kind === "talk" && e.steps[0].at === who) ?? null;
export const priceOf = (run: Run): number => (last(run) ? (PRICES[run.errand.id] ?? 0) : 0);

/** Машина стоит ровно на отмеченном месте */
export function inBay(car: Spot & { yaw: number }, bay: Bay): boolean {
  const [dx, dz] = [car.x - bay.x, car.z - bay.z];
  const along = -dx * Math.sin(bay.yaw) - dz * Math.cos(bay.yaw);
  const across = dx * Math.cos(bay.yaw) - dz * Math.sin(bay.yaw);
  return Math.abs(across) < 0.75 && Math.abs(along) < 1.1 && Math.abs(Math.sin(car.yaw - bay.yaw)) < 0.3;
}
/** До этого места достаёт рука, м; огни на дороге и пассажира собирает машина */
export const REACH = 1.5;
export const RIDE_REACH = 2.8;
