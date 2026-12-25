import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { texturesOf } from "@/components/warm-up";
import { findWay } from "@/lib/kolya";
import { PARTS } from "@/lib/rooms";
import { LOOSE, openPart } from "@/lib/walk";

describe("кадр не ждёт", () => {
  it("поиск дороги останавливается, когда время кадра вышло", () => {
    PARTS.forEach(openPart);
    const c = LOOSE.find((q) => q.part === "cellar")!;
    const next = findWay({ x: 1.6, z: 1.8, feet: 0 }, { x: c.x, z: c.z, feet: c.y }, 1);
    expect(next(Infinity, 0)).toBeUndefined();
    // самый долгий путь по церкви: без предела это сотня миллисекунд на телефоне
    const began = performance.now();
    expect(next(Infinity, 1)).toBeUndefined();
    expect(performance.now() - began).toBeLessThan(15);
    let way: ReturnType<typeof next> = undefined;
    for (let i = 0; way === undefined && i < 5000; i++) way = next(Infinity, 1);
    expect(way?.length).toBeGreaterThan(3);
  });

  it("к показу готовятся и обычные картинки, и вписанные в шейдер, каждая один раз", () => {
    const [map, tile] = [new THREE.DataTexture(new Uint8Array(4), 1, 1), new THREE.DataTexture(new Uint8Array(4), 1, 1)];
    const m = new THREE.MeshBasicMaterial({ map });
    expect(texturesOf(m, { map: { value: map }, tile: { value: tile }, time: { value: 1 }, none: { value: null } })).toEqual([map, tile]);
  });
});
