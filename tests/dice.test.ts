import * as THREE from "three";
import { expect, it } from "vitest";
import { dice } from "@/components/venue-rooms";

it("разрезанная сетка — те же треугольники, и каждый внутри своей клетки", () => {
  const whole = new THREE.Mesh(new THREE.PlaneGeometry(60, 60, 60, 60).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial());
  whole.scale.setScalar(0.5);
  whole.position.set(4, 0, -3);
  const root = new THREE.Group().add(whole);
  root.updateMatrixWorld(true);
  const count = whole.geometry.index!.count;
  const parts = dice(whole);
  root.updateMatrixWorld(true);
  expect(parts.length).toBeGreaterThan(3);
  expect(root.children).toEqual(parts);
  expect(parts.reduce((n, m) => n + m.geometry.index!.count, 0)).toBe(count);
  for (const m of parts) {
    const box = m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld);
    expect(Math.max(box.max.x - box.min.x, box.max.z - box.min.z)).toBeLessThan(17);
    expect(m.matrixWorld.elements).toEqual(whole.matrixWorld.elements);
  }
  const small = new THREE.Mesh(new THREE.PlaneGeometry(1, 1));
  expect(dice(small)).toEqual([small]);
});
