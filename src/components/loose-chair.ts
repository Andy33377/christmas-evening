import * as THREE from "three";
import { knocks, rocks, shifted, type Loose } from "@/lib/walk";

const step = new THREE.Matrix4();
const axis = new THREE.Vector3();
/** Сколько стул стоит на двух ножках, потом чуть отыгрывает в другую сторону, мс */
const UP = 340;
const BACK = 190;

/** Наклон качнувшегося стула, рад: туда, обратно на все ножки и слабый отыгрыш */
export const rockAngle = (a: number, t: number) => (t < UP ? a * Math.sin((Math.PI * t) / UP) : t < UP + BACK ? -0.28 * a * Math.sin((Math.PI * (t - UP)) / BACK) : 0);

/** Качание стульев: раз в кадр, до того как их переставят на экране. true — ещё качаются */
export function stepRocks(ms: number): boolean {
  for (const [c, r] of rocks) {
    // сильный удар слышно, когда ножки встают на пол
    if (r.t < UP && r.t + ms >= UP && r.a > 0.1 && ms < 1000) knocks.push({ x: c.x, z: c.z, y: c.y, kind: "chair" });
    r.t += ms;
    shifted.add(c);
    if (r.t >= UP + BACK) rocks.delete(c);
  }
  return rocks.size > 0;
}

/** Место стула: стоит, отодвинут на out метров или качается на ребре, в сторону которого его толкнули */
export function chairMatrix(m: THREE.Matrix4, c: Loose, out = 0): THREE.Matrix4 {
  m.makeRotationY(c.yaw).setPosition(c.x + Math.sin(c.yaw) * out, c.y, c.z + Math.cos(c.yaw) * out);
  const r = rocks.get(c);
  const lean = r ? rockAngle(r.a, r.t) : 0;
  if (!r || !lean) return m;
  const s = Math.sign(lean);
  const [ex, ez] = [(s * r.x * c.w) / 2, (s * r.z * c.d) / 2];
  m.multiply(step.makeTranslation(ex, 0, ez));
  m.multiply(step.makeRotationAxis(axis.set(r.z, 0, -r.x), lean));
  return m.multiply(step.makeTranslation(-ex, 0, -ez));
}
