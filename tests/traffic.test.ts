import { describe, expect, it } from "vitest";
import { CITY, ROADS } from "@/lib/city";
import { CYCLE, held, junctions, lightAt, stopsOn } from "@/lib/traffic";

describe("светофоры", () => {
  it("обеим улицам сразу зелёный не горит", () => {
    for (let t = 0; t < CYCLE; t += 0.25) expect(lightAt(t, 0) === "red" || lightAt(t, 1) === "red").toBe(true);
  });

  it("в городе есть перекрёстки", () => {
    expect(junctions(ROADS, (x) => Math.abs(x) < CITY.reach).length).toBeGreaterThan(3);
  });

  it("на красный машина встаёт перед перекрёстком, на зелёный едет", () => {
    const j = { x: 50, z: 0, ax: 0, az: 1, wa: 8, wb: 8 };
    const stops = stopsOn([[0, 0], [100, 0]], 200, [j]);
    expect(stops).toEqual([{ at: 42, axis: 1 }]);
    const lane = { len: 200, phase: 0, speed: 8, stops };
    let [gone, ran] = [0, false];
    for (let t = 0; t < CYCLE * 2; t += 0.05) {
      lane.phase += held(lane, t, 0.05);
      const s = ((lane.phase + (t * lane.speed) / lane.len) % 1) * lane.len;
      if (gone < 42 && s > 42.2 && s < 60 && lightAt(t, 1) === "red") ran = true;
      gone = s;
    }
    expect(ran).toBe(false);
    expect(lane.phase).toBeLessThan(0); // хоть раз стояла
  });
});
