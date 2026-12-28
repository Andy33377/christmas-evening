import { carAt, fitHouse, ringRoad } from "@/components/city-houses";
import { afterEach, describe, expect, it } from "vitest";
import { CITY, HOUSES, ROADS, type CityHouse } from "@/lib/city";
import { carFits, free, move, openPart, partAt, resetWalk, type Spot } from "@/lib/walk";

const walk = (from: Spot, to: Spot) => {
  let at = from;
  for (let i = 0; i < 4000 && Math.hypot(to.x - at.x, to.z - at.z) > 0.1; i++) {
    const far = Math.hypot(to.x - at.x, to.z - at.z);
    at = move(at, ((to.x - at.x) / far) * 0.08, ((to.z - at.z) / far) * 0.08);
  }
  return at;
};

describe("город по карте", () => {
  afterEach(resetWalk);
  const open = () => openPart("yard");

  it("в нём есть дома и улицы, и ни один дом не стоит на моделях двора", () => {
    expect(HOUSES.length).toBeGreaterThan(2000);
    expect(ROADS.length).toBeGreaterThan(300);
    const { x0, x1, z0, z1 } = CITY.model;
    expect(HOUSES.filter((h) => h.x > x0 && h.x < x1 && h.z > z0 && h.z < z1)).toEqual([]);
  });

  it("наша улица идёт дальше в обе стороны", () => {
    open();
    for (const [from, to] of [[-35, -100], [20, 110]]) {
      const end = walk({ x: from, z: -26 }, { x: to, z: -26 });
      expect(Math.abs(end.x - to)).toBeLessThan(0.5);
      expect(partAt(end, -0.4)).toBe("yard");
    }
  });

  it("сквозь дом не пройти и на машине не проехать", () => {
    open();
    const house = HOUSES.find((h) => Math.hypot(h.x, h.z) > 150 && h.w > 8 && h.d > 8)!;
    expect(free(house, -0.4)).toBe(false);
    const car = { x: house.x, z: house.z, yaw: 0 };
    expect(carFits({ x: -100, z: -26, yaw: Math.PI / 2 }, car, [], [])).toBe(false);
  });

  it("на машине можно уехать по улице далеко на юг и на север", () => {
    open();
    for (const side of [1, -1]) {
      const road = ROADS.find((r) => r.w >= 6 && r.pts.length > 1 && r.pts[0][1] * side > 200 && Math.hypot(r.pts[1][0] - r.pts[0][0], r.pts[1][1] - r.pts[0][1]) > 12)!;
      const [[ax, az], [bx, bz]] = road.pts;
      const car = { x: (ax + bx) / 2, z: (az + bz) / 2, yaw: Math.atan2(-(bx - ax), -(bz - az)) };
      expect(carFits(car, car, [], [])).toBe(true);
    }
  });

  it("за край карты не выйти", () => {
    open();
    expect(free({ x: CITY.reach + 5, z: -26 }, -0.4)).toBe(false);
  });
});

describe("настоящие дома вместо коробок", () => {
  const h = (w: number, d: number, floors: number): CityHouse => ({ x: 200, z: 200, w, d, a: 0, floors });

  it("обычный дом встаёт одним домом на свой участок", () => {
    const [one, ...rest] = fitHouse(h(10, 8, 1), 0);
    expect(rest).toEqual([]);
    expect(one.matrix.elements[12]).toBeCloseTo(200);
    expect(one.matrix.elements[14]).toBeCloseTo(200);
  });

  it("длинная многоэтажка собирается из секций вдоль длинной стороны", () => {
    const parts = fitHouse(h(12, 55, 5), 0);
    expect(parts).toHaveLength(5);
    const zs = parts.map((p) => p.matrix.elements[14]).sort((a, b) => a - b);
    expect(zs[4] - zs[0]).toBeCloseTo(44);
  });

  it("сарай и ангар остаются коробками", () => {
    expect(fitHouse(h(3, 3, 1), 0)).toEqual([]);
    expect(fitHouse(h(60, 40, 1), 0)).toEqual([]);
  });
});

describe("машины на дорогах", () => {
  const lane = ringRoad([[0, 0], [100, 0]], 0, 10);

  it("едет по своей стороне, в конце разворачивается и возвращается по другой", () => {
    expect(carAt(lane, 2)).toMatchObject({ x: 20, z: 1.6 });
    const back = carAt(lane, 10 + 0.32 + 2);
    expect(back.z).toBeCloseTo(-1.6);
    expect(back.x).toBeCloseTo(80);
    expect(Math.abs(back.yaw)).toBeCloseTo(Math.PI);
  });

  it("не прыгает: за десятую долю секунды не дальше пары метров", () => {
    let was = carAt(lane, 0);
    for (let t = 0.1; t < 45; t += 0.1) {
      const now = carAt(lane, t);
      expect(Math.hypot(now.x - was.x, now.z - was.z)).toBeLessThan(1.5);
      was = now;
    }
  });
});
