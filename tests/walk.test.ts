import { afterEach, describe, expect, it } from "vitest";
import { ROW_SEATS, SEATS } from "@/lib/hall-layout";
import { CORRIDOR, NURSERY, LAMPS, SWITCHES, TITHE, toWorld } from "@/lib/venue";
import { CHAINS, LINKS, PARTS, PLACES } from "@/lib/rooms";
import { atChurch, astray, atSwitches, atTithe, ceilingAt, chairAhead, clearance, DESK, doorAhead, doorOpen, DOORS, dropChair, escape, floorAt, free, heldChair, holdChair, inSight, isOpen, LIFT, LOOSE, looseChair, move, openPart, partAt, pinChairs, putChair, resetWalk, roomAt, setDoor, sitting, switchAhead, takeChair, turn, WALK, WALK_START, type Spot, carFits, waitsAhead } from "@/lib/walk";

const STEP = 0.1;
type Place = Spot & { feet: number };
/** Все точки, куда можно дойти от начала прогулки, со всеми лестницами */
function reachable(step = STEP): Place[] {
  // считаем от начала: иначе половинки шага округляются то туда, то сюда, и клетки теряются
  const key = (p: Place) => `${Math.round((p.x - WALK_START.x) / step)}:${Math.round((p.z - WALK_START.z) / step)}:${Math.round(p.feet / 0.4)}`; // под лестницей и на её нижней ступени — разные места
  const start = { ...WALK_START, feet: 0 };
  const seen = new Map([[key(start), start]]);
  const queue = [start];
  while (queue.length) {
    const p = queue.pop()!;
    for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
      const at = { x: p.x + dx, z: p.z + dz };
      const feet = floorAt(at, p.feet);
      const q = { ...at, feet };
      if (seen.has(key(q)) || !atChurch(at) || !free(at, p.feet) || Math.abs(feet - p.feet) > WALK.climb) continue;
      seen.set(key(q), q);
      queue.push(q);
    }
  }
  return [...seen.values()];
}
const openAll = () => PARTS.forEach(openPart);
/** Вся церковь с открытыми дверями: обход долгий, поэтому один на все проверки */
let whole: Place[] | null = null;
const everywhere = () => (whole ??= reachable(0.08));

// обход всей церкви с улицей занимает несколько секунд
describe("прогулка по залу", { timeout: 40_000 }, () => {
  afterEach(resetWalk);
  it("в комнату матери и ребёнка можно зайти через открытую дверь, но не сквозь стену", () => {
    const steps = (from: Spot, dx: number, dz: number, count: number) => Array.from({ length: count }).reduce<Spot>((at) => move(at, dx, dz, 0), from);
    const room = PLACES.find((r) => r.name === "Комната матери и ребёнка")!;
    const door = room.z0 + (NURSERY.door.from + NURSERY.door.to) / 2;
    expect(steps({ x: room.x0 - 0.5, z: door }, 0.05, 0, 40).x).toBeGreaterThan(room.x0 + 0.4);
    expect(steps({ x: room.x0 - 0.5, z: room.z0 + 1.3 }, 0.05, 0, 40).x).toBeLessThan(room.x0);
  });
  it("человек ходит с человеческой скоростью", () => {
    expect(WALK.speed).toBeGreaterThan(1);
    expect(WALK.speed).toBeLessThanOrEqual(1.5);
    expect(WALK.run).toBeLessThanOrEqual(2.5);
  });
  it("начинается на свободном месте", () => expect(free(WALK_START)).toBe(true));

  it("камера за спиной не уходит за стену, но над столами ей ничто не мешает", () => {
    expect(clearance(WALK_START, 0, 1, 2.5)).toBeGreaterThan(2);
    const corner = reachable().reduce((a, b) => (b.z > a.z ? b : a));
    expect(clearance(corner, 0, 1, 2.5)).toBeLessThan(0.5);
  });

  it("палец вправо — смотрим вправо, влево — влево, вниз — вниз", () => {
    const from = { yaw: 0, pitch: 0 }; // к сцене; yaw растёт влево
    expect(turn(from, 100, 0, 1.45).yaw).toBeLessThan(0);
    expect(turn(from, -100, 0, 1.45).yaw).toBeGreaterThan(0);
    expect(turn(from, 0, 100, 1.45).pitch).toBeLessThan(0);
    expect(turn(from, 0, -9999, 1.45).pitch).toBe(1.45);
  });

  it("стул берут в руки, несут сквозь ряды и ставят на свободное место", () => {
    const c = LOOSE.find((q) => q.kind === "hall")!;
    expect(takeChair(c)).toBe(true);
    expect(heldChair()).toBe(c);
    expect(takeChair(LOOSE[1])).toBe(false);
    holdChair(WALK_START, 0, 0);
    expect(c.y).toBeCloseTo(LIFT);
    expect(c.z).toBeLessThan(WALK_START.z);
    // стул в руках не мешает идти и не считается брошенным
    expect(move(WALK_START, 0, -0.05, 0).z).toBeCloseTo(WALK_START.z - 0.05);
    expect(astray(c)).toBe(false);
    expect(chairAhead(WALK_START, 0, () => true, 0)?.loose).not.toBe(c);
    expect(dropChair(WALK_START, 0, 0)).toBe(true);
    expect(heldChair()).toBeNull();
    expect(c.y).toBe(0);
    expect(astray(c)).toBe(true);
    expect(free({ x: c.x, z: c.z })).toBe(false);
    expect(free(WALK_START)).toBe(true);
  });

  it("занятый стул не взять, а в чужой стул его не поставить", () => {
    const c = LOOSE.find((q) => q.kind === "hall")!;
    pinChairs((id) => id === c.id);
    expect(takeChair(c)).toBe(false);
    pinChairs(() => false);
    const other = LOOSE.filter((q) => q.kind === "hall")[8];
    takeChair(c);
    dropChair({ x: other.x, z: other.z + 0.9 }, 0, 0);
    if (!heldChair()) expect(Math.hypot(c.x - other.x, c.z - other.z)).toBeGreaterThan(0.4);
    resetWalk();
    expect(heldChair()).toBeNull();
    expect(astray(c)).toBe(false);
  });

  it("стулья есть в каждой комнате с мебелью, и каждый можно унести и поставить", () => {
    openAll();
    for (const c of LOOSE.filter((q) => q.kind !== "hall")) {
      const from = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => ({ x: c.x + Math.sin(k * 0.785) * 0.8, z: c.z + Math.cos(k * 0.785) * 0.8, yaw: k * 0.785 })).find((p) => free(p, c.y));
      if (!from) continue;
      expect(takeChair(c), c.id).toBe(true);
      holdChair(from, from.yaw, c.y);
      expect(dropChair(from, from.yaw, c.y), c.id).toBe(true);
      resetWalk();
      openAll();
    }
  });

  it("каждая дверь открывается, закрывается и хлопает", () => {
    openAll();
    expect(DOORS.length).toBeGreaterThan(20);
    for (const key of new Set(DOORS.map((d) => d.key))) {
      setDoor(key, true);
      expect(doorOpen(key), key).toBe(true);
      setDoor(key, false, true);
      expect(doorOpen(key), key).toBe(false);
      expect(DOORS.find((d) => d.key === key)!.slam).toBe(true);
    }
    resetWalk();
    expect(DOORS.some((d) => d.slam)).toBe(false);
  });

  it("к выключателям можно подойти, издалека и спиной они не работают", () => {
    const near = reachable().filter((p) => atSwitches(p, Math.atan2(p.x - SWITCHES.x, p.z - SWITCHES.z)));
    expect(near.length).toBeGreaterThan(10);
    const p = near[0];
    expect(atSwitches(p, Math.atan2(p.x - SWITCHES.x, p.z - SWITCHES.z) + Math.PI)).toBe(false);
    expect(atSwitches(WALK_START, Math.PI)).toBe(false);
    expect(LAMPS.groups).toHaveLength(3);
  });

  it("к ящику для десятины можно подойти, сквозь него не пройти, дверь в коридор он не загораживает", () => {
    const near = reachable().filter((p) => atTithe(p, Math.atan2(p.x - TITHE.x, p.z - TITHE.z)));
    expect(near.length).toBeGreaterThan(10);
    expect(free(TITHE)).toBe(false);
    // откуда бы ни подошёл, рука достаёт до щели (0,83 м — ARM с запасом в hall-3d.tsx)
    const stuck = near.filter((from) => {
      let p: Spot = from;
      for (let i = 0; i < 60; i++) p = move(p, (TITHE.x - p.x) * 0.05, (TITHE.z - p.z) * 0.05);
      return Math.hypot(TITHE.x - p.x, TITHE.z - p.z) > 0.83;
    });
    expect(stuck).toEqual([]);
    expect(atTithe(near[0], Math.atan2(near[0].x - TITHE.x, near[0].z - TITHE.z) + Math.PI)).toBe(false);
    openPart("corridor");
    expect(reachable().some((p) => p.z > TITHE.z + 1.5)).toBe(true);
    // стоит справа от двери, если смотреть из зала (там x меньше)
    const doorEdge = CORRIDOR.door.x - CORRIDOR.door.w / 2;
    expect(doorEdge - (TITHE.x + TITHE.w / 2)).toBeGreaterThan(0.2);
  });

  it("сквозь стулья и стены не пройти", () => {
    for (const s of ROW_SEATS) expect(free(toWorld(s.x, s.y))).toBe(false);
    let p: Spot = WALK_START;
    for (let i = 0; i < 400; i++) {
      p = move(p, Math.sin(i * 1.7) * 0.6, Math.cos(i * 2.3) * 0.6);
      expect(free(p)).toBe(true);
    }
  });

  it("можно подойти к каждому ряду и подняться на сцену", () => {
    const all = reachable();
    for (const s of ROW_SEATS) {
      const c = toWorld(s.x, s.y);
      expect(Math.min(...all.map((p) => Math.hypot(p.x - c.x, p.z - c.z))), `ряд ${s.row}`).toBeLessThan(0.8);
    }
    expect(all.some((p) => floorAt(p) === 0.4)).toBe(true);
  });

  it("сбоку на сцену попадают только прыжком, а спуститься можно просто шагнув", () => {
    const [below, above] = [{ x: 4.8, z: -2 }, { x: 4.8, z: -2.7 }];
    expect([free(below), free(above), floorAt(below), floorAt(above)]).toEqual([true, true, 0, 0.4]);
    expect(floorAt(move(below, 0, above.z - below.z))).toBe(0);
    expect(floorAt(move(below, 0, above.z - below.z, 0.3))).toBe(0.4);
    expect(floorAt(move(above, 0, below.z - above.z))).toBe(0);
  });

  it("сесть можно на свободный стул перед собой, но не за спиной и не на занятый", () => {
    // вплотную годится и стул сбоку, поэтому берём место, где стул точно впереди
    const near = reachable().find((p) => (chairAhead(p, 0, () => true)?.z ?? p.z) < p.z - 0.4)!;
    const chair = chairAhead(near, 0, () => true)!;
    expect(chairAhead(near, 0, (id) => id !== chair.id)?.id).not.toBe(chair.id);
    expect(chairAhead(near, Math.PI, () => true)?.id).not.toBe(chair.id);
    // у колонн вплотную не пройти, к остальным стульям — можно
    const all = reachable();
    const open = SEATS.filter((s, i) => {
      const c = toWorld(ROW_SEATS[i].x, ROW_SEATS[i].y);
      return all.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < 1.2 && chairAhead(p, Math.atan2(p.x - c.x, p.z - c.z), (id) => id === s.id));
    });
    expect(open.length).toBeGreaterThan(SEATS.length * 0.9);
  });

  it("в ряду стул стоит на месте: человек проходит между рядами и садится", () => {
    const at = reachable().find((p) => chairAhead(p, 0, () => true))!;
    const chair = chairAhead(at, 0, () => true)!;
    expect(chair.pull).toBe(0);
    let last = sitting(at, chair, 0);
    for (let k = 0.01; k <= 1; k += 0.01) {
      const now = sitting(at, chair, k);
      expect(now.out).toBe(0);
      expect(Math.hypot(now.x - last.x, now.z - last.z), "без скачков").toBeLessThan(0.08);
      last = now;
    }
    expect(Math.hypot(last.x - chair.x, last.z - chair.z)).toBeLessThan(0.02);
  });

  it("стул у стола отодвигается, человек обходит его и садится; встать — то же самое в обратную сторону", () => {
    const chair = { x: 0, z: 0, yaw: 0, pull: 0.48 };
    const at = { x: 0.1, z: 0.9 };
    const start = sitting(at, chair, 0);
    expect(start).toMatchObject({ x: at.x, z: at.z, out: 0, sit: 0 });
    const end = sitting(at, chair, 1);
    expect([end.x - chair.x, end.z - chair.z, end.out, end.sit].map((n) => Math.abs(Math.round(n * 100)))).toEqual([0, 0, 0, 100]);
    expect(sitting(at, chair, 0.45).out).toBeGreaterThan(0.4);
    let last = start;
    for (let k = 0.01; k <= 1; k += 0.01) {
      const now = sitting(at, chair, k);
      expect(Math.hypot(now.x - last.x, now.z - last.z), "без скачков").toBeLessThan(0.08);
      last = now;
    }
  });

  it("в коридор можно выйти, только когда его модель загружена", () => {
    const back = 7.5;
    expect(Math.max(...reachable().map((p) => p.z))).toBeLessThan(back);
    openPart("corridor");
    const all = reachable();
    const z0 = back + CORRIDOR.wall;
    const mirror = { x: CORRIDOR.x1, z: z0 + CORRIDOR.mirror.z };
    expect(Math.min(...all.map((p) => Math.hypot(p.x - mirror.x, p.z - mirror.z))), "к зеркалу можно подойти").toBeLessThan(1);
    expect(Math.max(...all.map((p) => p.z)), "можно пройти под аркой").toBeGreaterThan(z0 + CORRIDOR.length + 1.5);
    for (const p of all) {
      if (p.z <= back) continue;
      expect(p.x).toBeGreaterThan(CORRIDOR.x0);
      expect(p.x).toBeLessThan(CORRIDOR.x1);
      expect(ceilingAt(p)).toBeLessThan(CORRIDOR.height);
    }
  });

  it("с открытыми дверями можно дойти до каждой комнаты и вернуться", () => {
    openAll();
    for (const d of DOORS) setDoor(d.key, true);
    const all = everywhere();
    for (const r of PLACES) {
      const here = all.filter((p) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1 && Math.abs(p.feet - r.y) < 0.75);
      expect(here.length, `${r.part}: ${r.name}`).toBeGreaterThan(5);
    }
    expect(all.some((p) => p.feet < -3), "внизу").toBe(true);
    // у компьютера можно сесть, и к нему подходят
    expect(Math.min(...all.filter((p) => Math.abs(p.feet - DESK.y) < 0.1).map((p) => Math.hypot(p.x - DESK.x, p.z - DESK.z)))).toBeLessThan(1);
  });

  it("закрытая дверь не пускает, открытая пускает; каждую можно открыть с обеих сторон", () => {
    openAll();
    for (const d of DOORS) setDoor(d.key, true);
    const all = everywhere();
    for (const key of new Set(DOORS.map((d) => d.key))) {
      const leaf = DOORS.find((d) => d.key === key)!;
      for (const open of [true, false]) {
        setDoor(key, open);
        expect(doorOpen(key)).toBe(open);
        const near = all.filter((p) => Math.abs(p.feet - leaf.y) < 0.3 && Math.hypot(p.x - leaf.at.x, p.z - leaf.at.z) < 1.2);
        const sides = new Set(
          near
            .filter((p) => free(p, p.feet) && doorAhead(p, Math.atan2(p.x - leaf.at.x, p.z - leaf.at.z), p.feet)?.key === key)
            .map((p) => Math.sign((p.x - leaf.at.x) * Math.sin(leaf.shut) + (p.z - leaf.at.z) * Math.cos(leaf.shut))),
        );
        expect(sides.size, `${key} ${open ? "открыта" : "закрыта"}`).toBe(2);
      }
      expect(free(leaf.at, leaf.y), key).toBe(false);
      setDoor(key, true);
    }
  });

  it("к каждому выключателю можно подойти, и он гасит настоящую комнату", () => {
    openAll();
    for (const d of DOORS) setDoor(d.key, true);
    const all = everywhere();
    const found = new Map(all.flatMap((p) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => switchAhead(p, (k * Math.PI) / 4, p.feet))).filter((s) => !!s).map((s) => [s.id, s]));
    const names = new Set(PLACES.map((r) => r.name));
    const lit = new Set([...found.values()].flatMap((s) => s.rooms));
    for (const name of lit) expect(names.has(name), name).toBe(true);
    for (const name of names) if (!/Лестница|[Дд]вор|Улица|Стоянка|[Сс]ад/.test(name)) expect(lit.has(name), `свет: ${name}`).toBe(true);
  });

  it("стул можно толкнуть, но не сквозь стену и не вместе с сидящим", () => {
    const at = { x: WALK_START.x, z: WALK_START.z };
    const chair = LOOSE.filter((c) => c.kind === "hall").sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0];
    const from = escape({ x: chair.x + Math.sin(chair.yaw) * 0.6, z: chair.z + Math.cos(chair.yaw) * 0.6 }, 0);
    const [dx, dz] = [chair.x - from.x, chair.z - from.z];
    const away = { x: from.x, z: from.z };
    pinChairs((id) => id === chair.id);
    const stop = move(away, dx, dz, 0, 1.3);
    expect(astray(chair)).toBe(false);
    pinChairs(() => false);
    const round = move(away, dx, dz, 0, 0);
    expect(astray(chair), "без толчка — обходит").toBe(false);
    expect(Math.hypot(round.x - stop.x, round.z - stop.z)).toBeLessThan(0.02);
    // сбоку: вдоль стола стул едет свободно
    const side = { x: chair.x + Math.cos(chair.yaw) * 0.6, z: chair.z - Math.sin(chair.yaw) * 0.6 };
    move(side, -Math.cos(chair.yaw) * 0.3, Math.sin(chair.yaw) * 0.3, 0, 1.3);
    resetWalk();
    expect(LOOSE.some(astray)).toBe(false);
  });

  it("стулья в дверях не запирают зал, даже занятые; свой ряд при этом насквозь не пройти", () => {
    openPart("corridor");
    const { x } = CORRIDOR.door;
    const chairs = LOOSE.filter((c) => c.part === "hall").slice(0, 4);
    /** шесть секунд обычным шагом к двери */
    const leave = () => {
      let at: Spot = { x, z: 5.3 };
      for (let i = 0; i < 360; i++) {
        const [dx, dz] = [x - at.x, 9 - at.z];
        const k = 1.3 / 60 / Math.hypot(dx, dz);
        at = move(at, dx * k, dz * k, 0, 1.3);
      }
      return at.z;
    };
    expect(leave()).toBeGreaterThan(8);
    for (const taken of [false, true])
      for (const count of [1, 2, 3, 4]) {
        chairs.slice(0, count).forEach((c, i) => putChair(c, { x: x + (i - (count - 1) / 2) * 0.48, z: 7.05, yaw: 0.3, y: 0 }));
        pinChairs((id) => taken && chairs.some((c) => c.id === id));
        expect(leave(), `стульев ${count}, заняты: ${taken}`).toBeGreaterThan(8);
        chairs.forEach((c) => putChair(c, c.home));
      }
    pinChairs(() => true);
    const [c] = chairs;
    let at: Spot = { x: c.x, z: c.z + 0.9 };
    if (free(at)) {
      for (let i = 0; i < 300; i++) at = move(at, 0, -1.3 / 60, 0, 1.3);
      expect(Math.hypot(at.x - c.x, at.z - c.z)).toBeGreaterThan(0.3);
    }
  });

  it("после любого бардака человек не застревает, стулья не уезжают в стены, сброс всё возвращает", () => {
    openAll();
    for (const d of DOORS) setDoor(d.key, true);
    let p: Spot = WALK_START;
    let feet = 0;
    let stuck = 0;
    for (let i = 0; i < 2500; i++) {
      const a = Math.sin(i * 0.013) * 5 + i * 0.002;
      const next = move(p, Math.sin(a) * 0.08, Math.cos(a) * 0.08, feet, i % 400 > 200 ? 2.3 : 1.3);
      stuck = Math.hypot(next.x - p.x, next.z - p.z) < 1e-4 ? stuck + 1 : 0;
      p = next;
      feet = floorAt(p, feet);
      expect(free(p, feet)).toBe(true);
    }
    const moved = LOOSE.filter(astray);
    expect(moved.length).toBeGreaterThan(2);
    for (const c of moved) expect([c.x, c.z, c.yaw].every(Number.isFinite)).toBe(true);
    resetWalk();
    expect(LOOSE.some(astray)).toBe(false);
    expect(looseChair(moved[0].id)).toBe(moved[0]);
  });

  it("двор открывается только вместе с участком за церковью, и туда проходят пешком и на машине", () => {
    const chain = CHAINS.find((c) => c.includes("yard"))!;
    expect(chain.indexOf("back")).toBeGreaterThanOrEqual(0);
    expect(chain.indexOf("back"), "иначе посреди двора невидимая граница").toBeLessThan(chain.indexOf("yard"));
    openAll();
    let at: Spot = { x: -11, z: 13 };
    for (let i = 0; i < 180; i++) at = move(at, 0, 0.05, floorAt(at, -0.3));
    expect(at.z).toBeGreaterThan(20);
    let car = { x: -13.5, z: 10, yaw: Math.PI };
    for (let i = 0; i < 200; i++) {
      const next = { ...car, z: car.z + 0.05 };
      if (carFits(car, next, [], [])) car = next;
    }
    expect(car.z).toBeGreaterThan(19.5);
  });

  it("от лестницы чердака до стоянки и сада — свободный проход без оградок", () => {
    openAll();
    const walk = (from: Spot, to: Spot) => {
      let at = from;
      const n = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.05);
      for (let i = 0; i < n; i++) at = move(at, (to.x - from.x) / n, (to.z - from.z) / n, floorAt(at, -0.3));
      expect(Math.hypot(at.x - to.x, at.z - to.z), `${from.x};${from.z} → ${to.x};${to.z}`).toBeLessThan(0.1);
    };
    const path = [{ x: 0.95, z: 24.2 }, { x: 3.4, z: 24 }, { x: 3.4, z: 19 }, { x: 19, z: 19 }];
    path.slice(1).forEach((to, i) => walk(path[i], to));
    walk({ x: 19, z: 18.5 }, { x: 19, z: 23 }); // со стоянки в сад
    walk({ x: 1, z: 24 }, { x: 1, z: 26.5 }); // от лестницы в сад
    walk({ x: 3, z: 30 }, { x: 9, z: 30 }); // и дальше по саду мимо фургона
  });

  it("из туалета нельзя выйти сквозь стену под лестницу, а с чердака — провалиться в зал", () => {
    openAll();
    const wc = PLACES.filter((r) => r.part === "corridor" && r.name === "Площадка у туалета" && r.z1 > 17.2);
    expect(wc.length).toBeGreaterThan(0);
    for (const r of wc) {
      const c = { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 };
      for (const [dx, dz] of [[4, 0], [-4, 0], [0, 6]]) {
        const p = move(c, dx, dz, 0);
        expect(wc.some((q) => p.x > q.x0 && p.x < q.x1 && p.z > q.z0 && p.z < q.z1), `${r.x0} → ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe(true);
      }
    }
    const attic = PLACES.find((r) => r.name === "Чердак")!;
    for (let x = attic.x0 + 0.4; x < attic.x1 - 0.4; x += 0.5)
      for (let z = attic.z0 + 0.4; z < attic.z1 - 0.4; z += 0.5) if (free({ x, z }, attic.y)) expect(floorAt({ x, z }, attic.y)).toBeCloseTo(attic.y);
  });

  it("с площадки за залом выходят прямо на стоянку, а дверь ждёт, пока улица загрузится", () => {
    const inside: Spot = { x: 7.8, z: 8.82 };
    openPart("corridor");
    expect(waitsAhead({ x: 5, z: 7 }, Math.PI, 0), "дверь из зала").toBe("ground.hall");
    openPart("ground");
    expect(waitsAhead(inside, -Math.PI / 2, 0)).toBe("ground.back");
    expect(doorAhead(inside, -Math.PI / 2, 0)).toBeNull();
    openAll();
    expect(waitsAhead(inside, -Math.PI / 2, 0)).toBeNull();
    expect(doorAhead(inside, -Math.PI / 2, 0)?.key).toBe("ground.back");
    const walk = (dx: number) => {
      let [at, feet] = [dx > 0 ? inside : { x: 11, z: 8.82 }, dx > 0 ? 0 : -0.3];
      for (let i = 0; i < 130; i++) {
        at = move(at, dx, 0, feet);
        feet = floorAt(at, feet);
      }
      return { ...at, feet };
    };
    setDoor("ground.back", false);
    expect(walk(0.05).x).toBeLessThan(8.8);
    setDoor("ground.back", true);
    expect(walk(0.05)).toMatchObject({ feet: -0.3 });
    expect(walk(0.05).x).toBeGreaterThan(10.5);
    expect(walk(-0.05).feet).toBe(0);
    expect(walk(-0.05).x).toBeLessThan(8);
  });

  it("пока модели нет, в помещение не войти; этажи не путаются", () => {
    expect(PARTS.filter(isOpen)).toEqual(["hall"]);
    openAll();
    // молодёжный зал под коридором: на одной точке два этажа
    const low = PLACES.find((r) => r.name === "Молодёжный зал")!;
    const c = { x: (low.x0 + low.x1) / 2, z: (low.z0 + low.z1) / 2 };
    expect(floorAt(c, low.y)).toBeCloseTo(low.y);
    expect(partAt(c, low.y)).toBe("cellar");
    expect(roomAt(c, low.y)?.name).toBe(low.name);
    expect(ceilingAt(c, low.y)).toBeLessThan(0);
    // чердак над залом: под ногами его пол, а не сцена
    for (const p of [{ x: 0.3, z: 0 }, { x: 0.3, z: -7 }, { x: 0.9, z: 14 }]) {
      expect(floorAt(p, 3.72)).toBeCloseTo(3.72);
      expect(partAt(p, 3.72)).toBe("attic");
      expect(floorAt(p, 0)).toBeLessThan(1);
    }
  });
});

describe("Рождественский сад", () => {
  afterEach(() => {
    resetWalk();
    PARTS.forEach(openPart);
  });
  it("от лестницы за церковью до ёлки доходят через ворота в стене, а сквозь стену — нет", () => {
    PARTS.forEach(openPart);
    const go = (x: number) => {
      let p: Spot = { x, z: 29 };
      for (let i = 0; i < 1500; i++) p = move(p, 0, 0.01, floorAt(p, -0.3));
      return p.z;
    };
    expect(go(-0.6)).toBeGreaterThan(40);
    expect(go(-17.5)).toBeLessThan(32.2);
    expect(partAt({ x: -0.6, z: 40 }, -0.27)).toBe("garden");
  });
});

describe("что видно через проёмы", () => {
  const link = (a: string, b: string) => LINKS.find((l) => l.parts.includes(a as never) && l.parts.includes(b as never))!;
  it("из кухни через две двери виден зал", () => expect(inSight({ x: 4.6, y: 1.6, z: 13 }, link("hall", "ground"))).toBe(true));
  it("с лестницы чердак виден только через дверь", () => {
    openAll();
    expect(inSight({ x: 0.95, y: 5.4, z: 18 }, link("attic", "back"))).toBe(true);
    expect(inSight({ x: 0.3, y: 5.4, z: 2 }, link("attic", "back"))).toBe(true);
    expect(inSight({ x: 0, y: 1.6, z: 3 }, link("attic", "back"))).toBe(false);
  });
  it("сквозь стену столовой площадку подвала не видно", () => expect(inSight({ x: -1, y: 1.6, z: 13.5 }, link("ground", "cellar"))).toBe(false));
  it("из дальнего класса не видно коридор у лестницы", () => expect(inSight({ x: 5.5, y: -1.4, z: -11 }, link("cellar", "classes"))).toBe(false));
  it("из середины зала видны все его двери", () => {
    for (const other of ["corridor", "ground", "annex"]) expect(inSight({ x: 0, y: 1.6, z: 0 }, link("hall", other))).toBe(true);
  });
  it("под залом его выключатели и ящик не действуют", () => {
    for (let x = -1; x < 5.7; x += 0.3)
      for (let yaw = 0; yaw < 6.3; yaw += 0.4) expect(atSwitches({ x, z: 8.4 }, yaw, -2.7) || atTithe({ x, z: 8.4 }, yaw, -2.7)).toBe(false);
  });
});
