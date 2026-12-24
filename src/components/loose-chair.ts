import * as THREE from "three";
import type { Loose } from "@/lib/walk";

/** Куда падает стул: направление в его осях, см. FALL в lib/walk.ts */
const SIDE: Record<number, [number, number]> = { 1: [0, 1], 2: [0, -1], 3: [1, 0], 4: [-1, 0] };
const step = new THREE.Matrix4();
const axis = new THREE.Vector3();

/** Место стула: стоит, отодвинут на out метров или падает (lean от 0 до 1) вокруг ребра, на которое его толкнули */
export function chairMatrix(m: THREE.Matrix4, c: Loose, lean: number, out = 0): THREE.Matrix4 {
  m.makeRotationY(c.yaw).setPosition(c.x + Math.sin(c.yaw) * out, c.y, c.z + Math.cos(c.yaw) * out);
  if (!lean || !c.tip) return m;
  const [lx, lz] = SIDE[c.tip];
  const [ex, ez] = [(lx * c.w) / 2, (lz * c.d) / 2];
  m.multiply(step.makeTranslation(ex, 0, ez));
  m.multiply(step.makeRotationAxis(axis.set(lz, 0, -lx), (lean * Math.PI) / 2));
  return m.multiply(step.makeTranslation(-ex, 0, -ez));
}
