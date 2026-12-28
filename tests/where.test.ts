import { describe, expect, it } from "vitest";
import { partOf } from "@/lib/where";

describe("где точка: от этого зависит, что видно", () => {
  it("в городе — это двор: машина и люди там не пропадают", () => {
    for (const [x, z] of [[105, -26], [-308, -279], [0, 300], [200, 0], [-55, -26]]) expect(partOf({ x, y: 0.6, z })).toBe("yard");
  });

  it("в зале — зал, в толще стены комнаты нет", () => {
    expect(partOf({ x: 0, y: 1.6, z: 0 })).toBe("hall");
    expect(partOf({ x: 0, y: 20, z: 0 })).toBeUndefined();
  });
});
