import { CAR, carFits, floorAt, type Car, type Spot } from "./walk";

/** Езда: руль и педали. Машина маленькая и небыстрая: улица короткая, а во дворе тесно */
export const DRIVE = { fast: 6.2, back: 2.4, gas: 3, brake: 8, roll: 3.2, steer: 0.8, base: 2.56 };
export type Driving = Car & { /** скорость, м/с: назад — меньше нуля */ v: number; /** поворот колёс, рад: вправо — больше нуля */ wheel: number; y: number };
export const parkedCar = (c: Car): Driving => ({ x: c.x, z: c.z, yaw: c.yaw, v: 0, wheel: 0, y: floorAt(c, CAR.y) });

/** Шаг машины: ahead и side — джойстик от −1 до 1. Возвращает силу удара, м/с: 0 — едет свободно */
export function drive(c: Driving, ahead: number, side: number, dt: number, cars: readonly Car[] = [], people: readonly Spot[] = []): number {
  const want = ahead > 0 ? ahead * DRIVE.fast : ahead * DRIVE.back;
  const rate = Math.abs(ahead) < 0.08 ? DRIVE.roll : c.v * ahead < 0 ? DRIVE.brake : DRIVE.gas;
  c.v = Math.abs(want - c.v) <= rate * dt ? want : c.v + Math.sign(want - c.v) * rate * dt;
  // чем быстрее, тем меньше поворачивается руль
  const turn = Math.max(-1, Math.min(1, side)) * DRIVE.steer * (1 - 0.45 * Math.min(1, Math.abs(c.v) / DRIVE.fast));
  c.wheel += (turn - c.wheel) * (1 - Math.exp(-dt * 7));
  const way = c.v * dt;
  const steps = Math.max(1, Math.ceil(Math.abs(way) / 0.06));
  for (let i = 0; i < steps && way; i++) {
    const d = way / steps;
    const yaw = c.yaw - (d * Math.tan(c.wheel)) / DRIVE.base;
    const mid = (c.yaw + yaw) / 2;
    const next = { x: c.x - Math.sin(mid) * d, z: c.z - Math.cos(mid) * d, yaw };
    if (!carFits(c, next, cars, people)) {
      const hit = Math.abs(c.v);
      c.v = 0;
      return hit;
    }
    Object.assign(c, next);
  }
  const y = floorAt(c, CAR.y);
  c.y += (y - c.y) * (1 - Math.exp(-dt * 10));
  return 0;
}

/** Ворота, которые откроет сигнал: рядом и не сметут машину створками */
export const GATE = { key: "yard.gate", x: -12.95, z: -17, reach: 11 };
export const nearGate = (c: Spot) => Math.hypot(c.x - GATE.x, c.z - GATE.z) < GATE.reach;

/** Куда выйти из машины: с водительской стороны, а если там тесно — где свободно */
export function exits(c: Car): Spot[] {
  const [fx, fz] = [-Math.sin(c.yaw), -Math.cos(c.yaw)];
  const out = CAR.wide / 2 + 0.45;
  return [[0.2, -1], [0.2, 1], [-1, -1], [-1, 1], [1.2, -1], [1.2, 1]].map(([along, s]) => ({ x: c.x + fx * along - fz * s * out, z: c.z + fz * along + fx * s * out })).concat([1, -1].map((s) => ({ x: c.x + fx * s * (CAR.long / 2 + 0.45), z: c.z + fz * s * (CAR.long / 2 + 0.45) })));
}
