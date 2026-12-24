import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createGait } from "@/components/gait";

/** Простая фигура: таз на 0,93 м, бедро 0,43, голень 0,42, щиколотка на 0,08 */
function figure() {
  const bone: Record<string, THREE.Object3D> = { root: new THREE.Object3D() };
  bone.root.position.y = 0.95;
  for (const [s, out] of [["L", -1], ["R", 1]] as const) {
    const [thigh, shin, foot, ball] = [0, 1, 2, 3].map(() => new THREE.Object3D());
    thigh.position.set(out * 0.1, -0.02, 0);
    shin.position.set(0, -0.43, -0.01);
    foot.position.set(0, -0.42, 0.02);
    ball.position.set(0, -0.08, -0.125);
    bone.root.add(thigh.add(shin.add(foot.add(ball))));
    Object.assign(bone, { [`upperleg01${s}`]: thigh, [`lowerleg01${s}`]: shin, [`foot${s}`]: foot, [`ball${s}`]: ball });
  }
  const gait = createGait(bone);
  const root = new THREE.Vector3();
  return {
    bone,
    walk(way: number, pace: number, dir = 0, ground?: (x: number, z: number) => number) {
      let yaw = 0;
      const { a } = gait.step({ way, pace, dir, low: 0, ground }, root, (a, go) => (yaw = -Math.sin(a) * go * 0.09));
      bone.root.position.copy(root);
      bone.root.rotation.set(0, yaw, 0);
      for (const s of ["L", "R"] as const) {
        const leg = gait.legs[s];
        bone[`upperleg01${s}`].quaternion.setFromEuler(leg.hip);
        bone[`lowerleg01${s}`].rotation.set(-leg.knee, 0, 0);
        bone[`foot${s}`].rotation.set(leg.foot, 0, leg.roll);
      }
      bone.root.updateMatrixWorld(true);
      return { a, knees: [gait.legs.L.knee, gait.legs.R.knee], hips: root.y, balls: (["L", "R"] as const).map((s) => bone[`ball${s}`].getWorldPosition(new THREE.Vector3())) };
    },
  };
}
/** Пройти path метров и вернуть места подушечек стоп в мире */
function stroll(pace: number, dir = 0, ground?: (z: number) => number) {
  const f = figure();
  const dt = 1 / 60;
  const frames = [];
  for (let i = 0; i < 240; i++) {
    const way = i * dt * pace;
    const z = -Math.cos(dir) * way;
    const level = ground?.(z) ?? 0;
    const r = f.walk(way, pace, dir, ground && ((_, dz) => ground(z + dz) - level));
    if (i > 5) frames.push({ ...r, world: r.balls.map((b) => ({ y: b.y + level, z: b.z + z })) });
  }
  return frames;
}

describe("походка", () => {
  it.each([["шагом", 1.3, 0], ["пятясь", 1.3, Math.PI], ["медленно", 0.8, 0]])("%s: стопа, стоящая на полу, не скользит и не проваливается", (_, pace, dir) => {
    const frames = stroll(pace, dir);
    let planted = 0;
    for (let i = 1; i < frames.length; i++)
      for (const s of [0, 1]) {
        const [was, now] = [frames[i - 1].world[s], frames[i].world[s]];
        expect(now.y).toBeGreaterThan(-0.02);
        if (now.y > 0.005 || was.y > 0.005) continue;
        planted++;
        expect(Math.abs(now.z - was.z)).toBeLessThan(0.012); // за кадр тело проходит 0,022 м
      }
    expect(planted).toBeGreaterThan(frames.length * 0.8);
    // хотя бы одна стопа всегда у пола, таз почти не прыгает, колени не выгибаются назад
    for (const f of frames) expect(Math.min(f.world[0].y, f.world[1].y)).toBeLessThan(0.02);
    const hips = frames.map((f) => f.hips);
    expect(Math.max(...hips) - Math.min(...hips)).toBeLessThan(0.08);
    for (const f of frames) for (const k of f.knees) expect(k).toBeGreaterThan(-0.1);
  });

  it("движения плавные: за кадр таз и стопы не прыгают", () => {
    for (const pace of [0.4, 1.3, 1.8, 2.3]) {
      const frames = stroll(pace);
      for (let i = 1; i < frames.length; i++) {
        expect(Math.abs(frames[i].hips - frames[i - 1].hips)).toBeLessThan(0.02);
        for (const s of [0, 1]) expect(Math.abs(frames[i].world[s].z - frames[i - 1].world[s].z)).toBeLessThan(0.03 + pace * 0.055);
      }
    }
  });

  it.each([["вверх", 1], ["вниз", -1]])("%s по лестнице каждая стопа находит свою ступень", (_, way) => {
    const stairs = (z: number) => way * 0.17 * Math.max(0, Math.floor(-z / 0.29));
    const frames = stroll(0.9, 0, stairs);
    let on = 0;
    for (let i = 1; i < frames.length; i++)
      for (const s of [0, 1]) {
        const [was, now] = [frames[i - 1].world[s], frames[i].world[s]];
        if (Math.abs(now.z - was.z) > 0.003) continue;
        on++;
        // подушечка или щиколотка — на одной из ступеней под стопой
        const under = [0, 0.05, 0.1, 0.15].map((k) => Math.abs(now.y - stairs(now.z + k)));
        expect(Math.min(...under)).toBeLessThan(0.06);
      }
    expect(on).toBeGreaterThan(100);
  });
});
