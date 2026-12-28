import { CAR, carFits, floorAt, type Car, type Spot } from "./walk";
import { inTown } from "./where";

/** Езда: руль и педали. Во дворе и у церкви тесно — там не разогнаться; на улицах города у каждой машины свой предел */
export const DRIVE = { yard: 7.5, back: 4, gas: 5.5, brake: 16, roll: 3.2, steer: 0.8, base: 2.56, grip: 11 };
export type Driving = Car & { /** скорость, м/с: назад — меньше нуля */ v: number; /** поворот колёс, рад: вправо — больше нуля */ wheel: number; y: number };
export const parkedCar = (c: Car): Driving => ({ x: c.x, z: c.z, yaw: c.yaw, v: 0, wheel: 0, y: floorAt(c, CAR.y) });

/** Шаг машины: ahead и side — джойстик от −1 до 1. Возвращает силу удара, м/с: 0 — едет свободно */
export function drive(c: Driving, ahead: number, side: number, dt: number, cars: readonly Car[] = [], people: readonly Spot[] = [], top = 14): number {
  const fast = inTown(c) ? top : DRIVE.yard;
  const want = ahead > 0 ? ahead * fast : ahead * DRIVE.back;
  // мощная машина и разгоняется резче; ближе к пределу — тяжелее
  const gas = DRIVE.gas * (top / 16 + 0.3) * (1 - 0.55 * Math.min(1, Math.abs(c.v) / top));
  // влетели с улицы во двор на скорости — тормозим
  const rate = Math.abs(c.v) > fast ? DRIVE.brake : Math.abs(ahead) < 0.08 ? DRIVE.roll : c.v * ahead < 0 ? DRIVE.brake : gas;
  c.v = Math.abs(want - c.v) <= rate * dt ? want : c.v + Math.sign(want - c.v) * rate * dt;
  // чем быстрее, тем меньше поворачивается руль
  const most = Math.min(DRIVE.steer, Math.atan((DRIVE.base * DRIVE.grip) / Math.max(1, c.v * c.v)));
  c.wheel += (Math.max(-1, Math.min(1, side)) * most - c.wheel) * (1 - Math.exp(-dt * 9));
  const way = c.v * dt;
  const steps = Math.max(1, Math.ceil(Math.abs(way) / 0.06));
  let scraped = 0;
  for (let i = 0; i < steps && way; i++) {
    const d = way / steps;
    const step = (yaw: number) => {
      const mid = (c.yaw + yaw) / 2;
      return { x: c.x - Math.sin(mid) * d, z: c.z - Math.cos(mid) * d, yaw };
    };
    const yaw = c.yaw - (d * Math.tan(c.wheel)) / DRIVE.base;
    let next: Car | undefined = step(yaw);
    if (!carFits(c, next, cars, people)) {
      // задели краем — скользим вдоль стены, а не встаём колом
      next = [0.04, -0.04, 0.09, -0.09, 0.16, -0.16].map((a) => step(yaw + a)).find((n) => carFits(c, n, cars, people));
      if (!next) {
        const hit = Math.abs(c.v);
        c.v = 0;
        return hit;
      }
      scraped = 1;
    }
    Object.assign(c, next);
  }
  if (scraped) c.v *= Math.exp(-dt * 1.5);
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
