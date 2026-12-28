import { CAR, carFits, floorAt, type Car, type Spot } from "./walk";
import { inTown } from "./where";

/** Езда: руль и педали. Во дворе и у церкви тесно — там не разогнаться; на улицах города у каждой машины свой предел */
export const DRIVE = { yard: 14, back: 4, gas: 5.5, brake: 16, roll: 3.2, steer: 0.8, base: 2.56, grip: 11 };
/** Как быстро шины гасят боковое скольжение, 1/с: чем меньше, тем дольше машину несёт по снегу */
export const SNOW = { yard: 9, road: 4.5, gas: 2.6, brake: 1.1 };
export type Driving = Car & { /** скорость, м/с: назад — меньше нуля */ v: number; /** поворот колёс, рад: вправо — больше нуля */ wheel: number; y: number; /** занос: скорость вбок, м/с, вправо — больше нуля */ lat: number };
export const parkedCar = (c: Car): Driving => ({ x: c.x, z: c.z, yaw: c.yaw, v: 0, wheel: 0, lat: 0, y: floorAt(c, CAR.y) });

/** Шаг машины: ahead и side — джойстик от −1 до 1. Возвращает силу удара, м/с: 0 — едет свободно */
export function drive(c: Driving, ahead: number, side: number, dt: number, cars: readonly Car[] = [], people: readonly Spot[] = [], top = 14, brake = false): number {
  const fast = inTown(c) ? top : DRIVE.yard;
  const want = brake ? 0 : ahead > 0 ? ahead * fast : ahead * DRIVE.back;
  // мощная машина и разгоняется резче; ближе к пределу — тяжелее
  const gas = DRIVE.gas * (top / 16 + 0.3) * (1 - 0.55 * Math.min(1, Math.abs(c.v) / top));
  // влетели с улицы во двор на скорости — тормозим
  // тормоз с вывернутым рулём на скорости — машину разворачивает: колёса заблокированы и не держат
  const skid = brake && Math.abs(c.v) > 7 && Math.abs(side) > 0.3;
  const grip = !inTown(c) ? SNOW.yard : skid ? SNOW.brake : ahead > 0.5 && Math.abs(side) > 0.5 && Math.abs(c.v) > 9 ? SNOW.gas : SNOW.road;
  const rate = skid ? DRIVE.brake * 0.45 : brake || Math.abs(c.v) > fast ? DRIVE.brake : Math.abs(ahead) < 0.08 ? DRIVE.roll : c.v * ahead < 0 ? DRIVE.brake : gas;
  c.v = Math.abs(want - c.v) <= rate * dt ? want : c.v + Math.sign(want - c.v) * rate * dt;
  // чем быстрее, тем меньше поворачивается руль
  const most = Math.max(skid ? DRIVE.steer * 0.4 : 0, Math.min(DRIVE.steer, Math.atan((DRIVE.base * DRIVE.grip) / Math.max(1, c.v * c.v))));
  c.wheel += (Math.max(-1, Math.min(1, side)) * most - c.wheel) * (1 - Math.exp(-dt * 9));
  const way = c.v * dt;
  const steps = Math.max(1, Math.ceil((Math.abs(way) + Math.abs(c.lat * dt)) / (Math.abs(c.v) > 16 ? 0.25 : 0.06)));
  let scraped = 0;
  for (let i = 0; i < steps && (way || c.lat); i++) {
    const d = way / steps;
    const h = dt / steps;
    const step = (yaw: number) => {
      const mid = (c.yaw + yaw) / 2;
      return { x: c.x - Math.sin(mid) * d + Math.cos(mid) * c.lat * h, z: c.z - Math.cos(mid) * d - Math.sin(mid) * c.lat * h, yaw };
    };
    const yaw = c.yaw - (d * Math.tan(c.wheel)) / DRIVE.base;
    let next: Car | undefined = step(yaw);
    if (!carFits(c, next, cars, people)) {
      // задели краем — скользим вдоль стены, а не встаём колом
      // ещё можно чуть подвинуться боком: из угла, где не повернуть, иначе не выбраться
      const aside = (n: Car, m: number) => ({ ...n, x: n.x + Math.cos(n.yaw) * m, z: n.z - Math.sin(n.yaw) * m });
      const turns = [0.04, -0.04, 0.09, -0.09, 0.16, -0.16].map((a) => step(yaw + a));
      next = [...turns, ...[0.025, -0.025].flatMap((m) => [step(yaw), step(c.yaw)].map((n) => aside(n, m)))].find((n) => carFits(c, n, cars, people));
      if (!next) {
        const hit = Math.hypot(c.v, c.lat);
        // с разгона машина отскакивает, а не прилипает к стене
        c.v = hit > 8 ? -c.v * 0.2 : 0;
        c.lat = 0;
        return hit;
      }
      scraped = 1;
    }
    // нос повернулся, а машина ещё летит по-старому: это и есть боковая скорость
    c.lat = (c.lat + c.v * (next.yaw - c.yaw)) * Math.exp(-grip * h);
    if (Math.abs(c.lat) < 0.02) c.lat = 0;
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
