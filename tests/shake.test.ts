import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SHAKE_GAP, SHAKE_MS, shakeAt } from "@/components/hug";
import { shakePoints } from "@/components/others";

describe("рукопожатие", () => {
  it("руки протягиваются, пожимаются и отпускаются", () => {
    expect(shakeAt(-1).k).toBe(0);
    expect(shakeAt(1200).k).toBe(1);
    expect(shakeAt(1700).pat).toBeGreaterThan(0.8);
    expect(shakeAt(SHAKE_MS).k).toBe(0);
  });

  it("ладони двух людей сходятся в одной точке, куда бы они ни смотрели", () => {
    for (const yaw of [0, 0.7, 2.4, -1.9]) {
      const a = { x: 2, z: 3, feet: 0 };
      const b = { x: 2 - Math.sin(yaw) * SHAKE_GAP, z: 3 - Math.cos(yaw) * SHAKE_GAP, feet: 0 };
      const world = (p: typeof a, y: number, v: THREE.Vector3) => v.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), y).add(new THREE.Vector3(p.x, p.feet, p.z));
      const mine = shakePoints(a, yaw, b, 0.02);
      const theirs = shakePoints(b, yaw + Math.PI, a, 0.02);
      expect(world(a, yaw, mine.at).distanceTo(world(b, yaw + Math.PI, theirs.at))).toBeLessThan(1e-6);
      expect(mine.at.z).toBeLessThan(-0.3); // перед собой
      expect(mine.pal.x).toBeLessThan(-0.1); // правое плечо друга — слева
      expect(mine.near).toBe(1);
    }
  });
});
