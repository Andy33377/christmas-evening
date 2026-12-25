import type { Place } from "./game/errands";
import { floorAt, type Spot } from "./walk";

/** Прохожий на улице: гуляет туда и обратно, рядом с человеком останавливается, а приглашённый идёт за ним по его следам */
export type Passer = { at: Spot; feet: number; yaw: number; way: number; pace: number; /** идёт за человеком */ follows: boolean; /** остался там, куда его привели */ stays: boolean; trail: Spot[]; to: number; rest: number };
const GAP = 1.25;
const NOTICE = 2.8;

export const createPasser = (home: Place): Passer => ({ at: { x: home.x, z: home.z }, feet: home.feet, yaw: Math.PI, way: 0, pace: 0, follows: false, stays: false, trail: [], to: 1, rest: 3 });

const turnTo = (p: Passer, yaw: number, dt: number) => void (p.yaw += Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw)) * (1 - Math.exp(-dt * 7)));
/** Шаг к точке; true — дошёл */
function walkTo(p: Passer, to: Spot, speed: number, dt: number): boolean {
  const [dx, dz] = [to.x - p.at.x, to.z - p.at.z];
  const far = Math.hypot(dx, dz);
  const step = Math.min(far, speed * dt);
  if (far > 0.02) {
    turnTo(p, Math.atan2(-dx, -dz), dt);
    p.at = { x: p.at.x + (dx / far) * step, z: p.at.z + (dz / far) * step };
    p.way += step;
  }
  return far - step < 0.05;
}

/** you — человек, который гуляет; null — он в машине или его нет */
export function stepPasser(p: Passer, home: Place, stroll: Place | null, you: (Spot & { feet: number }) | null, dt: number) {
  let speed = 0;
  const near = you && Math.abs(you.feet - p.feet) < 0.8 ? Math.hypot(you.x - p.at.x, you.z - p.at.z) : Infinity;
  if (p.follows) {
    const last = p.trail[p.trail.length - 1] ?? p.at;
    if (you && Math.hypot(you.x - last.x, you.z - last.z) > 0.2) p.trail.push({ x: you.x, z: you.z });
    let left = 0;
    p.trail.reduce((a, b) => ((left += Math.hypot(b.x - a.x, b.z - a.z)), b), p.at);
    // отстал — догоняет, подошёл — ждёт
    if (left > GAP) speed = Math.min(3.4, 0.8 + (left - GAP) * 1.1);
    for (let go = speed * dt; go > 0 && p.trail.length; ) {
      const next = p.trail[0];
      const far = Math.hypot(next.x - p.at.x, next.z - p.at.z);
      walkTo(p, next, 1, Math.min(go, far));
      go -= Math.max(far, 0.001);
      if (go >= 0) p.trail.shift();
    }
    if (!speed && you) turnTo(p, Math.atan2(p.at.x - you.x, p.at.z - you.z), dt);
  } else if (you && near < NOTICE) turnTo(p, Math.atan2(p.at.x - you.x, p.at.z - you.z), dt);
  else if (stroll && !p.stays) {
    if (p.rest > 0) p.rest -= dt;
    else {
      speed = 0.95;
      if (walkTo(p, p.to ? stroll : home, speed, dt)) Object.assign(p, { to: 1 - p.to, rest: 3 + 4 * Math.random() });
    }
  }
  p.pace += (speed - p.pace) * (1 - Math.exp(-dt * 8));
  const floor = floorAt(p.at, p.feet);
  p.feet += (floor - p.feet) * (1 - Math.exp(-dt * 12));
}
