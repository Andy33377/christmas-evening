import * as THREE from "three";

/**
 * Походка. Стопа ставится на пол и стоит на месте, пока человек проходит над ней: ноги не скользят.
 * Из положения стоп считаются колени и бёдра, из длины ног — высота таза. По лестнице каждая стопа находит свою ступень.
 */
export type Ground = (x: number, z: number) => number;
export type Step = {
  way: number; pace: number;
  /** куда идёт относительно взгляда: 0 — вперёд, π — пятится, ±π/2 — боком (плюс — вправо) */
  dir: number;
  low: number;
  /** высота пола под точкой в осях человека (x — вправо, z — назад) относительно его ступней; нет — пол ровный */
  ground?: Ground;
};
type Leg = { hip: THREE.Euler; knee: number; foot: number; roll: number; toe: number };
type Joint = { hip: THREE.Vector3; rest: number; lean: number; side: number; shin: number; a: number; b: number };

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const SOLE = { ball: 0.125, heel: 0.05 };
const wave = (k: number, a: number, b: number) => smoothstep(k, a, b);

export function createGait(bone: Record<string, THREE.Object3D>) {
  const joint = (s: "L" | "R"): Joint => {
    const [thigh, shin, foot] = [bone[`upperleg01${s}`], bone[`lowerleg01${s}`], bone[`foot${s}`]];
    const hip = new THREE.Vector3();
    for (let o: THREE.Object3D | null = thigh; o && o !== bone.root; o = o.parent) hip.add(o.position);
    const [t, l] = [shin.position, foot.position];
    return { hip, a: Math.hypot(t.y, t.z), b: Math.hypot(l.y, l.z), lean: Math.atan2(-t.z, -t.y), shin: Math.atan2(-l.z, -l.y), side: Math.atan2(t.x + l.x, -(t.y + l.y)), rest: 0 };
  };
  const joints = { L: joint("L"), R: joint("R") };
  const base = bone.root.position.clone();
  // высота щиколотки над полом, когда фигура стоит прямо
  for (const s of ["L", "R"] as const) {
    const j = joints[s];
    j.rest = base.y + j.hip.y - (j.a * Math.cos(j.lean) + j.b * Math.cos(j.shin));
  }
  const legs: Record<"L" | "R", Leg> = { L: { hip: new THREE.Euler(0, 0, 0, "ZXY"), knee: 0, foot: 0, roll: 0, toe: 0 }, R: { hip: new THREE.Euler(0, 0, 0, "ZXY"), knee: 0, foot: 0, roll: 0, toe: 0 } };
  let phase = 0;
  let last = NaN;
  const at = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  const pitch = { L: 0, R: 0 };

  return {
    legs,
    /** Поставить стопы. root — таз: сюда пишется его место, а его поворот уже нужен. Возвращает фазу шага, рад: sin > 0 — левая нога впереди */
    step({ way, pace, dir, low, ground }: Step, root: THREE.Vector3, turn: (a: number, go: number, run: number) => number): { a: number; go: number; run: number } {
      const go = smoothstep(pace, 0.04, 0.7);
      const run = smoothstep(pace, 1.5, 2.15);
      // короткий шаг у медленного, длинный у бегущего
      const forward = Math.max(0, Math.cos(dir));
      const stride = lerp(lerp(0.62, 1.28, smoothstep(pace, 0.1, 1.25)) * lerp(0.7, 1, forward), 1.95, run);
      const gone = Math.abs(way - last);
      if (gone < 1) phase = (phase + gone / stride) % 1;
      last = way;
      const a = phase * Math.PI * 2 + Math.PI / 2;
      const yaw = turn(a, go, run);
      const stance = lerp(0.62, 0.38, run);
      const travel = stride * stance;
      const ahead = travel * lerp(0.43, 0.36, run);
      const [dx, dz] = [Math.sin(dir) * 0.6, -Math.cos(dir)]; // вбок ноги расходятся меньше, иначе задевали бы друг друга
      let height = Infinity;
      for (const s of ["L", "R"] as const) {
        const j = joints[s];
        const u = (phase + (s === "L" ? 0 : 0.5)) % 1;
        const planted = u < stance;
        const v = planted ? u / stance : (u - stance) / (1 - stance);
        // путь стопы относительно тела: на полу — ровно назад, в воздухе — плавно вперёд, без рывка на отрыве и касании
        const glide = v * v * (3 - 2 * v);
        let f = planted ? ahead - travel * v : ahead - travel + travel * glide - stride * (1 - stance) * v * (1 - v) * (1 - 2 * v);
        const roll = planted ? wave(v, 0.62, 1) : 1 - wave(v, 0.05, 0.55);
        const strike = planted ? 1 - wave(v, 0, 0.16) : wave(v, 0.62, 0.98);
        const down = roll * lerp(0.62, 0.95, run) * forward * go; // носок вниз
        const up = strike * lerp(0.3, 0.1, run) * forward * go; // носок вверх, опора на пятку
        let y = planted ? 0 : Math.sin(v ** 0.8 * Math.PI) * lerp(0.075 - forward * 0.035, 0.13, run) * go;
        y += (j.rest * (Math.cos(down) - 1) + SOLE.ball * Math.sin(down)) + (j.rest * (Math.cos(up) - 1) + SOLE.heel * Math.sin(up));
        const slide = SOLE.ball * (1 - Math.cos(down)) + j.rest * Math.sin(down) - j.rest * Math.sin(up);
        // стоя, человек держит стопы чуть врозь и одну чуть впереди
        const idle = s === "L" ? 0.035 : -0.03;
        f *= go;
        const foot = at[s].set(j.hip.x * lerp(1.12, 0.72, go) + dx * f, 0, base.z + j.hip.z + dz * (f + slide) - idle * (1 - go));
        if (ground) {
          const level = (g: number) => {
            const h = ground(foot.x + dx * (g - f), foot.z + dz * (g - f));
            return clamp(h, -0.42, 0.42);
          };
          if (planted || go < 0.05) y += level(f);
          else {
            const [from, to] = [level((ahead - travel - stride * (1 - stance) * v) * go), level((ahead + stride * (1 - stance) * (1 - v)) * go)];
            // вверх стопа поднимается сразу, вниз опускается в конце шага
            y += lerp(from, to, to > from ? wave(v, 0, 0.55) : wave(v, 0.4, 1));
          }
        }
        foot.y = y + j.rest;
        pitch[s] = up - down;
        // таз не выше, чем позволяет почти прямая нога; у бегущего обе ноги бывают в воздухе
        const long = (j.a + j.b) * 0.992;
        const reach = Math.hypot(foot.x - j.hip.x, foot.z - base.z - j.hip.z);
        const top = foot.y + Math.sqrt(Math.max(0.09, long * long - reach * reach)) - j.hip.y;
        height = height === Infinity ? top : -Math.log((Math.exp(-top * 60) + Math.exp(-height * 60)) / 2) / 60 - 0.004;
      }
      const flight = base.y - 0.045 + Math.cos(4 * Math.PI * (phase - 0.44)) * 0.028;
      root.set(base.x, lerp(Math.min(height, base.y), Math.min(flight, height + 0.12), run) - low * 0.21, base.z);
      root.x += Math.sin(a) * -0.016 * go; // вес переходит на опорную ногу
      const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
      for (const s of ["L", "R"] as const) {
        const j = joints[s];
        const [wx, wy, wz] = [at[s].x - root.x, at[s].y - root.y, at[s].z - root.z];
        // стопа в осях повёрнутого таза, от тазобедренного сустава
        const x = wx * cos - wz * sin - j.hip.x;
        const y = wy - j.hip.y;
        const z = wx * sin + wz * cos - j.hip.z;
        const tall = Math.hypot(x, y);
        const d = clamp(Math.hypot(tall, z), Math.abs(j.a - j.b) + 0.02, (j.a + j.b) * 0.9995);
        const knee = Math.acos(clamp((d * d - j.a * j.a - j.b * j.b) / (2 * j.a * j.b), -1, 1));
        const thigh = Math.atan2(-z, tall) + Math.atan2(j.b * Math.sin(knee), j.a + j.b * Math.cos(knee));
        const leg = legs[s];
        const tilt = Math.atan2(x, -y) - j.side;
        leg.hip.set(thigh - j.lean, -yaw, tilt, "ZXY");
        leg.knee = knee + j.shin - j.lean;
        leg.foot = pitch[s] - (leg.hip.x - leg.knee);
        leg.roll = -tilt;
        leg.toe = Math.max(0, -pitch[s]) * 0.9;
      }
      return { a, go, run };
    },
  };
}

/** Куда человек идёт относительно взгляда: по тому, как он сдвинулся за кадр. Мелкая дрожь сети не разворачивает ноги */
export function createHeading() {
  let [x, z, side, ahead] = [NaN, NaN, 0, 1];
  return (px: number, pz: number, yaw: number): number => {
    const [dx, dz] = [px - x, pz - z];
    [x, z] = [px, pz];
    const gone = Math.hypot(dx, dz);
    if (gone > 1e-4 && gone < 1) {
      const k = Math.min(1, gone / 0.12);
      side += (((dx * Math.cos(yaw) - dz * Math.sin(yaw)) / gone) - side) * k;
      ahead += (((-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / gone) - ahead) * k;
    }
    return Math.atan2(side, ahead);
  };
}
/** Пол под человеком для походки: x — вправо, z — назад от него */
export const under = (floorAt: (at: { x: number; z: number }, feet: number) => number, at: { x: number; z: number }, yaw: number, feet: number): Ground => {
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  return (x, z) => floorAt({ x: at.x + x * cos + z * sin, z: at.z - x * sin + z * cos }, feet) - feet;
};
