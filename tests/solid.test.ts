import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PARTS, PLACES } from "@/lib/rooms";
import { readSolid, setSolid, solidAt, unpack } from "@/lib/solid";
import { HALL } from "@/lib/hall-layout";
import { DOORS, eyeRoom, floorAt, free, leash, openPart, resetWalk, setDoor, WALK, WALK_START, type Spot } from "@/lib/walk";
import { modelsHash } from "../scripts/solid/hash";

const { head, body } = readSolid(readFileSync("public/models/solid.bin"));
/** Камера за спиной, как на прогулке: дальше от головы, взгляд yaw и pitch */
const behind = (at: Spot, feet: number, yaw: number, pitch = -0.1) => (d: number) => ({
  x: at.x + Math.sin(yaw) * Math.cos(pitch) * d,
  y: feet + WALK.eye - Math.sin(pitch) * d,
  z: at.z + Math.cos(yaw) * Math.cos(pitch) * d,
});

describe("камера не смотрит сквозь стены и вещи", () => {
  beforeAll(() => {
    PARTS.forEach(openPart);
    setSolid(head, inflateSync(body));
  });
  afterAll(() => {
    setSolid(null);
    resetWalk();
  });

  it("карта построена от нынешних моделей", () => {
    expect(head.hash, "модели пересобраны: запустите npm run solid:build").toBe(modelsHash("."));
  });

  it("в проходе зала свободно, а стена и пол заняты", () => {
    expect(leash(behind(WALK_START, 0, 0), 2.5)).toBe(2.5);
    expect(solidAt(-HALL.width / 200, 1.6, 6.9)).toBe(true);
    expect(solidAt(1.6, 0.05, 1.8)).toBe(true); // пол
  });

  it("камера не бывает внутри вещей и за ними, где бы человек ни стоял", () => {
    let [seen, bad] = [0, 0];
    for (const r of PLACES)
      for (let x = r.x0 + 0.3; x < r.x1; x += Math.max(0.5, (r.x1 - r.x0) / 12))
        for (let z = r.z0 + 0.3; z < r.z1; z += Math.max(0.5, (r.z1 - r.z0) / 12)) {
          const feet = floorAt({ x, z }, r.y);
          if (!free({ x, z }, feet, { chairs: false })) continue;
          for (let k = 0; k < 8; k++) {
            const at = behind({ x, z }, feet, (k * Math.PI) / 4);
            const far = leash(at, 2.5);
            if (!far) continue;
            seen++;
            for (let d = 0.15; d <= far; d += 0.05) {
              const p = at(d);
              if (solidAt(p.x, p.y, p.z)) {
                bad++;
                break;
              }
            }
          }
        }
    expect(seen).toBeGreaterThan(2000);
    expect(bad / seen).toBeLessThan(0.002); // проверка идёт шагом 5 см, уголок клетки может проскочить
  });

  it("закрытая дверь держит камеру, открытая пропускает, а створка в движении считается там, где она сейчас", () => {
    const at = behind({ x: -4.65, z: 6.6 }, 0, 0);
    setDoor("corridor.hall", false);
    const shut = leash(at, 2.5);
    expect(at(shut).z).toBeLessThan(DOORS.find((d) => d.key === "corridor.hall")!.hinge.z - 0.05);
    setDoor("corridor.hall", true);
    expect(leash(at, 2.5)).toBeGreaterThan(shut + 0.5);
    const half = DOORS.filter((d) => d.key === "corridor.hall");
    half.forEach((d) => (d.now = d.shut));
    expect(leash(at, 2.5)).toBeCloseTo(shut);
    half.forEach((d) => (d.now = undefined));
  });

  it("человек за спиной не оказывается перед самой камерой, а тот, кого обнимают, не мешает", () => {
    const at = behind(WALK_START, 0, 0);
    expect(leash(at, 2.5, [{ x: WALK_START.x, z: WALK_START.z + 2, feet: 0, seat: -1 }])).toBeLessThan(1.8);
    expect(leash(at, 2.5, [{ x: WALK_START.x, z: WALK_START.z + 0.2, feet: 0, seat: -1 }])).toBe(2.5);
  });

  it("глаза отодвигаются от вещи к свободному месту", () => {
    expect(eyeRoom({ x: 1.6, y: 1.65, z: 1.8 })).toBeNull();
    const p = eyeRoom({ x: 1.6, y: 0.12, z: 1.8 })!;
    expect(solidAt(p.x, p.y, p.z)).toBe(false);
  });

  it("проверка кадра быстрая", () => {
    const people = Array.from({ length: 50 }, (_, i) => ({ x: i % 7, z: i % 5, feet: 0, seat: -1 }));
    const began = performance.now();
    for (let i = 0; i < 1000; i++) leash(behind(WALK_START, 0, i / 100), 2.5, people);
    expect((performance.now() - began) / 1000).toBeLessThan(0.3);
  });
});

it("карта распаковывается одинаково в стороне от кадров и на старом телефоне", async () => {
  const { body } = readSolid(new Uint8Array(readFileSync("public/models/solid.bin")));
  const right = inflateSync(body);
  expect(right.equals(await unpack(body))).toBe(true);
  const has = globalThis.DecompressionStream;
  Reflect.deleteProperty(globalThis, "DecompressionStream");
  try {
    expect(right.equals(await unpack(body))).toBe(true);
  } finally {
    globalThis.DecompressionStream = has;
  }
});
