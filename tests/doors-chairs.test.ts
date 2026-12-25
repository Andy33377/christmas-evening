import * as THREE from "three";
import { afterEach, describe, expect, it } from "vitest";
import { createLevel, Field } from "@/components/field";
import { PARTS } from "@/lib/rooms";
import { chairNumber, unpackChair } from "@/lib/online/world";
import { rockAngle, stepRocks } from "@/components/loose-chair";
import { astray, DOORS, doorOpen, dropChair, escape, floorAt, free, holdChair, LOOSE, move, openPart, partAt, putChair, resetWalk, rocks, setDoor, takeChair, WALK, type Loose } from "@/lib/walk";

afterEach(resetWalk);

describe("стулья не пропадают", () => {
  const field = () => {
    const level = createLevel([{ geometry: new THREE.BufferGeometry(), material: new THREE.MeshBasicMaterial() }], 1);
    const f = new Field([{ x: 0, z: -5 }], 0.5, 0.95, () => [level]);
    f.sort(null, []);
    return { f, level };
  };
  const eye = (yaw: number) => {
    const c = new THREE.PerspectiveCamera(60, 1, 0.1, 50);
    c.rotation.y = yaw;
    c.updateMatrixWorld();
    return new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
  };
  it("переставленный стул виден там, куда его поставили, а не там, где он стоял", () => {
    const { f, level } = field();
    f.draw(eye(0), [level]);
    expect(level.shown).toBe(1);
    f.move(0, 0, 5, 0); // унесли за спину
    f.draw(eye(0), [level]);
    expect(level.shown).toBe(0);
    f.draw(eye(Math.PI), [level]);
    expect(level.shown).toBe(1);
  });
  it("стул из сообщения сервера не окажется в чужой части церкви, где его не нарисовать", () => {
    const c = LOOSE.find((q) => q.part === "hall")!;
    const at = unpackChair(c, [4000, 4000, 0, 0]);
    expect(chairNumber(c)).toBeGreaterThanOrEqual(0);
    expect(partAt(at, at.y)).toBe(c.part);
  });
});

describe("двери не бьют и не переносят сквозь стены", { timeout: 40_000 }, () => {
  it("из-под любой створки человек отходит недалеко на свободное место", () => {
    PARTS.forEach(openPart);
    let moved = 0;
    for (const d of DOORS)
      for (const open of [true, false])
        for (let r = 0.3; r < 1.5; r += 0.3)
          for (let a = 0; a < 16; a++) {
            setDoor(d.key, !open);
            const at = { x: d.at.x + r * Math.cos((a * Math.PI) / 8), z: d.at.z + r * Math.sin((a * Math.PI) / 8) };
            const feet = floorAt(at, d.y + 0.1);
            if (!free(at, feet) || Math.abs(feet - d.y) > 0.5) continue;
            setDoor(d.key, open);
            expect(doorOpen(d.key)).toBe(open);
            const to = escape(at, feet, d.key);
            const far = Math.hypot(to.x - at.x, to.z - at.z);
            if (far) moved++;
            expect(far, `${d.key} ${open} ${at.x.toFixed(2)} ${at.z.toFixed(2)}`).toBeLessThan(1.5);
            expect(free(to, feet), `${d.key} ${open} ${at.x.toFixed(2)} ${at.z.toFixed(2)}`).toBe(true);
            expect(Math.abs(floorAt(to, feet) - feet)).toBeLessThanOrEqual(WALK.climb);
          }
    expect(moved).toBeGreaterThan(50);
  });
});

describe("стулья ведут себя как настоящие", () => {
  /** человек за спинкой стула, перед которым свободно: толкает его вперёд */
  const behind = (c: Loose, far: number) => ({ x: c.x + Math.sin(c.yaw) * far, z: c.z + Math.cos(c.yaw) * far });
  /** стул посреди прохода, вокруг которого пусто */
  const lone = () => {
    const c = LOOSE.find((q) => q.kind === "hall")!;
    for (let x = -7; x < 7; x += 0.25)
      for (let z = -4; z < 6; z += 0.25)
        if ([0.8, 0.4, 0, -0.4, -0.8, -1.2].every((k) => free({ x: x + 0.12, z: z + k }, 0) && free({ x: x - 0.12, z: z + k }, 0) && floorAt({ x, z: z + k }, 0) === 0)) {
          putChair(c, { x, z, yaw: 0 }, true);
          return c;
        }
    throw new Error("нет места");
  };
  const walk = (c: Loose, seconds: number, pace: number) => {
    let at = behind(c, 0.75);
    for (let i = 0; i < seconds * 60; i++) at = move(at, 0, -pace / 60, 0, pace);
    return at;
  };
  it("подошёл вплотную — стул стоит; давит дальше — едет вперёд и не обгоняет человека", () => {
    const c = lone();
    const z = c.z;
    walk(c, 0.35, 1.3);
    expect(c.z).toBe(z);
    walk(c, 1.6, 0.75);
    expect(c.z).toBeLessThan(z - 0.2);
    expect(c.z).toBeGreaterThan(z - 1.2);
  });
  it("с разбега стул качнётся и встаёт на все ножки", () => {
    const c = lone();
    walk(c, 0.3, 2.3);
    expect(rocks.get(c)!.a).toBeGreaterThan(0.1);
    let steps = 0;
    while (stepRocks(16) && steps++ < 200);
    expect(steps).toBeLessThan(60);
    for (let t = 0; t < 700; t += 10) expect(Math.abs(rockAngle(0.15, t))).toBeLessThan(0.16);
    expect(rockAngle(0.15, 700)).toBe(0);
  });
  it("человек прошёл по залу между столами — ряды на месте", () => {
    let p = { x: 0, z: 0 };
    let far = 0;
    for (const c of LOOSE.filter((q) => q.kind === "hall").slice(0, 150)) {
      // мимо каждого стула: вдоль ряда, задевая спинки
      const from = { x: c.x + Math.sin(c.yaw) * 0.52 - Math.cos(c.yaw) * 0.5, z: c.z + Math.cos(c.yaw) * 0.52 + Math.sin(c.yaw) * 0.5 };
      if (!free(from, 0)) continue;
      p = from;
      for (let i = 0; i < 40; i++) {
        const next = move(p, (Math.cos(c.yaw) - Math.sin(c.yaw) * 0.25) * 0.022, (-Math.sin(c.yaw) - Math.cos(c.yaw) * 0.25) * 0.022, 0, 1.3);
        far += Math.hypot(next.x - p.x, next.z - p.z);
        p = next;
      }
    }
    expect(far).toBeGreaterThan(10);
    expect(LOOSE.filter(astray).length).toBeLessThan(4);
  });
  it("стул, поставленный почти на место, встаёт ровно в ряд", () => {
    const c = LOOSE.filter((q) => q.kind === "hall").find((q) => free(behind(q, 0.8), 0))!;
    const at = behind(c, 0.8);
    takeChair(c);
    holdChair(at, c.yaw, 0);
    expect(dropChair(at, c.yaw + 0.1, 0)).toBe(true);
    expect([c.x, c.z, c.yaw]).toEqual([c.home.x, c.home.z, c.home.yaw]);
  });
});
