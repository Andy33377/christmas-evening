import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { drive, exits, GATE, parkedCar, type Driving } from "@/lib/car";
import { advance, asksFor, begin, follower, goals, inBay, last, passenger, REACH, stepOf, waiting, type Run } from "@/lib/game/errand-run";
import { BAYS, CARS, ERRANDS, isNpc, PASSERS, type Place } from "@/lib/game/errands";
import { DEEDS, pointsOf, PRICES } from "@/lib/game/rules";
import { PARTS } from "@/lib/rooms";
import { atChurch, type Car, carFits, floorAt, free, openPart, parkCars, resetWalk, setDoor, WALK, WALK_START } from "@/lib/walk";

const STEP = 0.25;
/** Все места, куда можно дойти от начала прогулки: двери открываются, стулья не сдвинуты */
function flood(): Map<string, number[]> {
  const seen = new Map<string, number[]>();
  const queue = [{ x: Math.round(WALK_START.x / STEP), z: Math.round(WALK_START.z / STEP), feet: 0 }];
  for (let n = 0; n < queue.length; n++) {
    const p = queue[n];
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = { x: p.x + i, z: p.z + j };
      const at = { x: q.x * STEP, z: q.z * STEP };
      const feet = floorAt(at, p.feet);
      const key = `${q.x},${q.z}`;
      const levels = seen.get(key) ?? [];
      if (levels.some((y) => Math.abs(y - feet) < 0.6) || Math.abs(feet - p.feet) > WALK.climb) continue;
      if (!atChurch(at)) continue;
      if (![0.5, 1].every((k) => free({ x: (p.x + i * k) * STEP, z: (p.z + j * k) * STEP }, p.feet, { doors: false }))) continue;
      seen.set(key, [...levels, feet]);
      queue.push({ ...q, feet });
    }
  }
  return seen;
}

describe("поручения", () => {
  let reached: Map<string, number[]>;
  const standsBy = (at: Place, reach: number) => {
    for (let x = at.x - reach; x <= at.x + reach; x += STEP)
      for (let z = at.z - reach; z <= at.z + reach; z += STEP) {
        const [i, j] = [Math.round(x / STEP), Math.round(z / STEP)];
        if (Math.hypot(i * STEP - at.x, j * STEP - at.z) <= reach && reached.get(`${i},${j}`)?.some((y) => Math.abs(y - at.feet) < 0.6)) return true;
      }
    return false;
  };
  beforeAll(() => {
    PARTS.forEach(openPart);
    parkCars(CARS);
    reached = flood();
  });

  it("до каждого места можно дойти и дотянуться", () => {
    const far = ERRANDS.flatMap((e) =>
      e.steps.flatMap((s) => (s.kind === "ride" ? [] : s.kind === "use" || s.kind === "film" ? s.at : [s.at]).filter((at) => !isNpc(at) && !standsBy(at, s.kind === "lead" ? s.reach : s.kind === "film" ? 3 : REACH - 0.1)).map((at) => `${e.id}: ${JSON.stringify(at)}`)),
    );
    expect(far).toEqual([]);
  });

  it("прохожие стоят и гуляют на свободном месте", () => {
    for (const { name, home, stroll } of Object.values(PASSERS)) {
      expect(standsBy(home, 0.3), name).toBe(true);
      for (let k = 0; stroll && k <= 1; k += 0.05) expect(free({ x: home.x + (stroll.x - home.x) * k, z: home.z + (stroll.z - home.z) * k }, home.feet), `${name} ${k}`).toBe(true);
    }
  });

  it("каждое поручение проходится до конца, руки в конце свободны", () => {
    for (const e of ERRANDS) {
      let run: Run | null = begin(e.id)!;
      const total = e.steps.reduce((s, q) => s + (q.kind === "use" || q.kind === "ride" || q.kind === "film" ? q.at.length : 1), 0);
      for (let n = 0; n < total; n++) {
        const step = stepOf(run!);
        if (step.kind === "take") expect(run!.carry, e.id).toBeNull();
        if (step.kind === "give") expect(run!.carry, e.id).not.toBeNull();
        expect(last(run!), `${e.id} ${n}`).toBe(n === total - 1);
        run = advance(run!, goals(run!)[0].i);
      }
      expect(run, e.id).toBeNull();
    }
  });

  it("вещи ждут на своих местах и остаются там, где их поставили", () => {
    const start = begin("snow")!;
    expect(waiting(start)).toHaveLength(5);
    const next = advance(start, 2)!;
    expect(next.left).toEqual([0, 1, 3, 4]);
    expect(advance(next, 2)).toBe(next); // второй раз то же место не считается
    const wood = advance(begin("wood")!, 0)!;
    expect(wood.carry).toBe("logs");
    let lights = begin("lanterns")!;
    lights = advance(lights, 0)!;
    expect(lights.placed).toEqual([{ prop: "lantern", at: expect.objectContaining({ feet: -0.3 }) }]);
  });

  it("кто ведёт, кто едет и кто о чём просит", () => {
    const guest = advance(begin("guest")!, 0);
    expect(follower(guest)).toBe("passer");
    const taxi = advance(advance(begin("taxi")!, 0)!, 0);
    expect(passenger(taxi)).toBe("neighbour");
    expect(asksFor("ded", new Set())?.id).toBe("park");
    expect(asksFor("ded", new Set(["park", "flyers"]))).toBeNull();
  });

  it("баллы тратятся, а опыт нет", () => {
    expect(pointsOf(150, new Set())).toBe(150);
    expect(pointsOf(160, new Set(["register"]))).toBe(160 - PRICES.register!);
    // накопить на регистрацию можно за день на одной улице
    expect(ERRANDS.filter((e) => !PRICES[e.id]).reduce((s, e) => s + DEEDS[e.id], 0)).toBeGreaterThan(500);
  });
});

describe("машина", () => {
  afterEach(() => {
    resetWalk();
    PARTS.forEach(openPart);
  });
  const people = Object.values(PASSERS).map((p) => p.home);
  /** Водитель, который едет по точкам */
  const ride = (c: Driving, way: [number, number][], others: Car[] = [CARS[1]]) => {
    let t = 0;
    for (const [x, z] of way)
      for (; Math.hypot(x - c.x, z - c.z) > 0.7; t += 1 / 60) {
        if (t > 90) return false;
        const turn = Math.atan2(Math.sin(Math.atan2(c.x - x, c.z - z) - c.yaw), Math.cos(Math.atan2(c.x - x, c.z - z) - c.yaw));
        drive(c, 0.24, Math.max(-1, Math.min(1, -turn * 2.5)), 1 / 60, others, people);
      }
    for (let i = 0; i < 180; i++) drive(c, 0, 0, 1 / 60, others, people);
    return true;
  };

  it("обе машины стоят свободно, и из них можно выйти", () => {
    PARTS.forEach(openPart);
    for (const c of CARS) {
      expect(carFits(c, { ...c, x: c.x + 0.01 }, CARS.filter((o) => o !== c), people)).toBe(true);
      parkCars(CARS);
      expect(exits(c).some((p) => free(p, floorAt(p, -0.3)))).toBe(true);
    }
  });

  it("в городе разгоняется, во дворе — нет, а касательный удар о стену не останавливает", () => {
    PARTS.forEach(openPart);
    const city = { ...parkedCar({ x: 0, z: 0, yaw: -Math.PI / 2 }), x: 300, z: 300 };
    for (let i = 0; i < 240; i++) drive(city, 1, 0, 1 / 60, [], [], 30);
    expect(Math.abs(city.v)).toBeGreaterThan(12);
    const yard = parkedCar(CARS[1]);
    for (let i = 0; i < 40; i++) drive(yard, 1, 0, 1 / 60, [], [], 30);
    expect(yard.v).toBeLessThanOrEqual(7.5);
  });

  it("через закрытые ворота не проехать, через открытые — до обеих стоянок", () => {
    PARTS.forEach(openPart);
    const way: [number, number][] = [[-12.7, -18.2], [-12.9, -12], [-14.4, -7.5], [-14.4, BAYS.ded.z]];
    expect(ride(parkedCar(CARS[0]), way)).toBe(false);
    setDoor(GATE.key, true);
    const car = parkedCar(CARS[0]);
    expect(ride(car, way)).toBe(true);
    expect(inBay(car, BAYS.ded)).toBe(true);
    // синяя выезжает со двора мимо дедушкиной, разворачивается на улице и возвращается к крыльцу
    const blue = parkedCar(CARS[1]);
    expect(ride(blue, [[-14.2, 6], [-12, 0], [-11.8, -6], [-12.8, -12], [-12.9, -19], [-10, -24], [-3, -26]], [car])).toBe(true);
    const back = parkedCar({ x: -7, z: -23.4, yaw: Math.PI / 2 });
    expect(ride(back, [[-9.6, -23.2], [-12.7, -19.4], [-12.9, -12], [-12, -6], [-11.8, -1], [-14.2, 4.6], [-14.4, BAYS.church.z]], [car])).toBe(true);
    expect(inBay(back, BAYS.church)).toBe(true);
  });

  it("упёрлась — останавливается, задним ходом уезжает; на человека не едет", () => {
    PARTS.forEach(openPart);
    const c = parkedCar({ x: -14.4, z: 0, yaw: 0 });
    let hit = 0;
    for (let i = 0; i < 1200; i++) hit = Math.max(hit, drive(c, 1, 0.4, 1 / 60));
    expect(hit).toBeGreaterThan(0.5);
    const z = c.z;
    for (let i = 0; i < 60; i++) drive(c, -1, 0.4, 1 / 60);
    expect(Math.hypot(c.z - z)).toBeGreaterThan(0.4);
    const d = parkedCar({ x: -14.4, z: 6, yaw: Math.PI });
    for (let i = 0; i < 300; i++) drive(d, 1, 0, 1 / 60, [], [{ x: -14.4, z: 10 }]);
    expect(d.z).toBeLessThan(7.6);
  });
});

it("тормоз только тормозит, назад машина едет на задней передаче", () => {
  const c = { ...parkedCar({ x: 0, z: 0, yaw: -Math.PI / 2 }), x: 300, z: 300 };
  for (let i = 0; i < 60; i++) drive(c, 1, 0, 1 / 30);
  expect(c.v).toBeGreaterThan(2);
  for (let i = 0; i < 90; i++) drive(c, 0, 0, 1 / 30, [], [], 14, true);
  expect(c.v).toBe(0);
  const from = c.x;
  for (let i = 0; i < 45; i++) drive(c, -1, 0, 1 / 30);
  expect(c.x).toBeLessThan(from - 1);
});

it("на снегу заносит: тормоз с вывернутым рулём разворачивает машину боком", () => {
  const go = () => {
    const c = { ...parkedCar({ x: 0, z: 0, yaw: 0 }), x: 1250, z: 1250 };
    for (let i = 0; i < 90; i++) drive(c, 1, 0, 1 / 30, [], [], 45);
    return c;
  };
  const straight = go();
  drive(straight, 0, 0, 1 / 30, [], [], 45, true);
  expect(straight.lat).toBe(0);
  const turned = go();
  let slid = 0;
  for (let i = 0; i < 30; i++) {
    drive(turned, 0, 1, 1 / 30, [], [], 45, true);
    slid = Math.max(slid, Math.abs(turned.lat));
  }
  expect(slid).toBeGreaterThan(5);
  for (let i = 0; i < 90; i++) drive(turned, 0, 0, 1 / 30, [], [], 45);
  expect(Math.abs(turned.lat)).toBeLessThan(0.1);
});
