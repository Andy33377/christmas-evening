import * as THREE from "three";
import { drive, DRIVE, exits, GATE, nearGate, parkedCar, type Driving } from "@/lib/car";
import { advance, asksFor, begin, follower, goals, inBay, passenger, priceOf, REACH, RIDE_REACH, stepOf, waiting, type Run } from "@/lib/game/errand-run";
import { FILM, inShot } from "@/lib/game/camera";
import { BAYS, CARS, isNpc, PASSERS, STUDIO, type Npc, type Place, type PropId, type Studio } from "@/lib/game/errands";
import type { Deed } from "@/lib/game/rules";
import { createPasser, stepPasser, type Passer } from "@/lib/passer";
import type { Hero } from "@/lib/heroes";
import { REGISTER } from "@/lib/venue";
import { doorOpen, floorAt, free, parkCars, setDoor, sight, toCar, type Car, type Spot } from "@/lib/walk";
import { dropProps, hold, prop } from "./errand-props";
import { createHeading, under } from "./gait";
import { solid } from "./gear";
import { footShadow, type HallScene } from "./hall-scene";
import type { Janitor } from "./janitor";
import { caption, discard } from "./others";
import { loadFigures, loadKit, type Figure, type FigureKit } from "./people";
import { roomTinted } from "./room-light";
import { play } from "./sounds";
import { glowTexture } from "./venue-model";
import { headlights } from "./venue-yard";

/** Что показать человеку о поручении */
export type ErrandView = { id: Deed; title: string; text: string; left: number; total: number };
/** Что можно сделать прямо здесь: touch — дотронуться рукой, drive — сесть за руль */
export type Offer = { kind: "touch" | "talk" | "drive"; label: string; at: THREE.Vector3; run: () => void };
type Me = Spot & { yaw: number; feet: number };

type Host = {
  hall: HallScene;
  prepare: (o: THREE.Object3D) => Promise<unknown>;
  /** дядя Коля и брат Анатолий, когда придут */
  local: (id: "k" | "j") => Janitor | undefined;
  note: (text: string) => void;
  done: () => ReadonlySet<string>;
  points: () => number;
  /** засчитать на сервере; false — не вышло */
  finish: (what: Deed) => Promise<boolean>;
  onView: (view: ErrandView | null) => void;
  /** открыть окно студии; done — человек справился */
  open: (what: Studio, done: () => void) => void;
  /** камера из студии у человека */
  camera: () => boolean;
  invalidate: () => void;
};

/** Эдик в своей куртке и без шапки: он в помещении */
const HEROES: Record<Exclude<keyof typeof PASSERS, "edik">, { hero: Hero; hat: number; brim: number; beard?: number }> = {
  passer: { hero: "e", hat: 0x2f4a63, brim: 0x24394d },
  ded: { hero: "c", hat: 0x4a3a2c, brim: 0x6b5642, beard: 0xc9c6bf },
  neighbour: { hero: "f", hat: 0x8d3340, brim: 0xeadfcd },
};
type Who = keyof typeof PASSERS;
const WHO = Object.keys(PASSERS) as Who[];
const PAINT = [0xb79f78, 0x2b5688];
/** Столько мест бывает в одном шаге */
const PINS = 6;
const NEAR_NPC = 2;

/** Вязаная шапка: на улице зима */
function hat({ hat, brim, beard }: (typeof HEROES)[keyof typeof HEROES], glue: THREE.Material): THREE.Mesh {
  const dome = new THREE.SphereGeometry(0.112, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.52).scale(0.93, 1.05, 1.1);
  const cuff = new THREE.TorusGeometry(0.108, 0.02, 8, 24).rotateX(Math.PI / 2).scale(0.93, 1.35, 1.1);
  const paint = (g: THREE.BufferGeometry, hex: number) => {
    const c = new THREE.Color(hex);
    return g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
  };
  const m = new THREE.Mesh(paint(dome, hat), glue);
  m.add(new THREE.Mesh(paint(cuff, brim), glue));
  if (beard) {
    // седая борода и усы; шапка сидит на 13 см выше оси головы
    const chin = new THREE.SphereGeometry(0.062, 16, 12).scale(0.98, 0.95, 0.62).translate(0, -0.212, -0.078);
    const lip = (s: number) => new THREE.SphereGeometry(0.02, 10, 8).scale(1.35, 0.5, 0.6).rotateZ(s * -0.35).translate(s * 0.021, -0.166, -0.118);
    for (const g of [chin, lip(-1), lip(1)]) m.add(new THREE.Mesh(paint(g, beard), glue));
  }
  return m;
}

/** Кузов красной машины из модели двора перекрашивается; фары, стёкла и снег остаются как были */
function painted(mesh: THREE.Mesh, hex: number): THREE.Mesh {
  const g = mesh.geometry.clone();
  const [c, p] = [g.attributes.color, g.attributes.position];
  const to = new THREE.Color(hex);
  const out = new Float32Array(c.count * 3);
  for (let i = 0; i < c.count; i++) {
    const [r, gr, b] = [c.getX(i), c.getY(i), c.getZ(i)];
    const tail = p.getX(i) < -1.85 && p.getY(i) > 0.55 && p.getY(i) < 0.78;
    const red = r > gr * 2 && r > b * 1.7 && !tail;
    // яркость запечённого света остаётся, меняется только краска
    const k = red ? r / 0.153 : 0;
    out.set(red ? [to.r * k, to.g * k, to.b * k] : [r, gr, b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(out, 3));
  return new THREE.Mesh(g, mesh.material);
}

/** Картинка с текстом на плоскости */
function sign(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): THREE.Mesh {
  const c = document.createElement("canvas");
  [c.width, c.height] = [Math.round(w * 512), Math.round(h * 512)];
  draw(c.getContext("2d")!, c.width, c.height);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), roomTinted(solid(0xffffff, { map, transparent: true })));
}

export type ErrandScene = ReturnType<typeof createErrands>;

export function createErrands({ hall, prepare, local, note, done, points, finish, onView, open, camera: hasCamera, invalidate }: Host) {
  const group = new THREE.Group();
  hall.scene.add(group);
  let run: Run | null = null;
  /** последнее дело отправлено на сервер, ждём ответа */
  let sending = false;
  let disposed = false;
  let walking = false;
  const kept = new THREE.Group();
  const wait = new THREE.Group();
  group.add(kept, wait);
  let hands: THREE.Object3D | null = null;
  let handsId: PropId | null = null;

  // --- указатели над местами ---
  const pinShape = new THREE.OctahedronGeometry(0.075).scale(1, 1.55, 1);
  const pinPaint = new THREE.MeshBasicMaterial({ color: 0xf0b94a, toneMapped: false });
  const halo = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffcf7a, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const pins = Array.from({ length: PINS }, () => {
    const o = new THREE.Group();
    const glow = new THREE.Sprite(halo);
    glow.scale.setScalar(0.5);
    o.add(new THREE.Mesh(pinShape, pinPaint), glow);
    o.visible = false;
    group.add(o);
    return o;
  });

  // --- стол регистрации ---
  const desk = new THREE.Group();
  const table = prop("desk");
  const plate = sign(0.62, 0.2, (ctx, w, h) => {
    ctx.fillStyle = "#f6efe0";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1c3b2f";
    ctx.font = `600 ${h * 0.42}px "Literata Variable", Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Регистрация", w / 2, h / 2);
  });
  plate.position.set(REGISTER.w / 2 + 0.006, 0.52, 0);
  plate.rotation.y = Math.PI / 2;
  desk.add(table, plate);
  desk.position.set(REGISTER.x, 0, REGISTER.z);
  group.add(desk);

  // --- места «P» ---
  const spots = Object.values(BAYS).map((b) => {
    const m = sign(2.3, 4.8, (ctx, w, h) => {
      ctx.strokeStyle = ctx.fillStyle = "#f3e3b8";
      ctx.lineWidth = 26;
      ctx.strokeRect(20, 20, w - 40, h - 40);
      ctx.font = `700 ${w * 0.62}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("P", w / 2, h / 2);
    });
    m.rotation.set(-Math.PI / 2, 0, b.yaw);
    m.position.set(b.x, floorAt(b, -0.3) + 0.03, b.z);
    m.visible = false;
    group.add(m);
    return { bay: b, mesh: m };
  });

  // --- прохожие ---
  type Body = { kit: FigureKit; figure: Figure; group: THREE.Group; foot: THREE.Object3D; headed: ReturnType<typeof createHeading> };
  type Local = { who: Who; me: Passer; body: Body | null; asked: boolean; name: THREE.Sprite; speech: THREE.Sprite | null; until: number };
  const shadow = footShadow();
  const wool = roomTinted(solid(0xffffff, { vertexColors: true, side: THREE.DoubleSide, roughness: 0.95 }));
  const people: Local[] = WHO.map((who) => ({ who, me: createPasser(PASSERS[who].home), body: null, asked: false, name: caption(PASSERS[who].name, false), speech: null, until: 0 }));
  /** below — Эдик внизу, остальные на улице: каждого грузим, только когда к нему идут */
  const summon = async (below: boolean) => {
    for (const p of people) {
      if (p.asked || (p.who === "edik") !== below) continue;
      p.asked = true;
      try {
        const kit = await (p.who === "edik" ? loadKit("m") : loadFigures(HEROES[p.who].hero));
        const figure = kit.make();
        const g = new THREE.Group();
        if (p.who !== "edik") {
          const cap = hat(HEROES[p.who], wool);
          cap.position.set(0, 0.135, -0.012);
          figure.root.getObjectByName("head")?.add(cap);
        }
        const foot = new THREE.Mesh(shadow.geometry, shadow.material);
        g.add(figure.root, foot);
        await prepare(new THREE.Group().add(kit.sample));
        if (disposed) return kit.dispose();
        g.add(p.name);
        g.visible = false;
        hall.scene.add(g);
        p.body = { kit, figure, group: g, foot, headed: createHeading() };
        invalidate();
      } catch {
        p.asked = false; // сеть подвела — попробуем в другой раз
        return;
      }
    }
  };
  const personOf = (id: Npc) => people.find((p) => p.who === id);
  const hush = (p: Local) => {
    if (p.speech) discard(p.speech);
    p.speech = null;
  };
  const tell = (id: Npc, text?: string) => {
    if (!text) return;
    if (id === "k" || id === "j") return local(id)?.tell(text);
    const p = personOf(id)!;
    hush(p);
    p.speech = caption(text, true);
    p.until = performance.now() + 3500 + text.length * 55;
    if (p.body) p.body.group.add(p.speech);
    else note(`${PASSERS[id as Who].name}: ${text}`);
  };
  const whereIs = (id: Npc): (Spot & { feet: number }) | null => {
    if (id === "k" || id === "j") return local(id)?.place() ?? null;
    const { me } = personOf(id)!;
    return { ...me.at, feet: me.feet };
  };
  const placeOf = (at: Place | Npc) => (isNpc(at) ? whereIs(at) : at);

  // --- машины ---
  type Auto = { root: THREE.Group; set: (k: number) => void; lean: number; dip: number };
  const autos: Auto[] = [];
  const cars: Driving[] = CARS.map(parkedCar);
  const taken = new Set<number>();
  let mine: number | null = null;
  const others = () => cars.filter((_, i) => i !== mine);
  const park = () => parkCars(autos.length ? others() : []);

  /** сколько секунд каждое место уже в кадре */
  const filmed = new Map<number, number>();
  const show = () => {
    filmed.clear();
    const step = run && stepOf(run);
    wait.clear();
    if (run) for (const { prop: id, at } of waiting(run)) wait.add(stand(id, at));
    const carry = run?.carry ?? null;
    if (carry !== handsId) {
      hands?.removeFromParent();
      hands = (handsId = carry) ? prop(carry!) : null;
      if (hands) group.add(hands);
    }
    const lead = follower(run);
    for (const p of people) {
      if (p.me.follows && p.who !== lead) Object.assign(p.me, { follows: false, stays: true, trail: [] });
      else if (p.who === lead) Object.assign(p.me, { follows: true, stays: false });
    }
    for (const s of spots) s.mesh.visible = step?.kind === "ride" && step.bay === s.bay;
    const total = !step ? 0 : step.kind === "use" || step.kind === "ride" || step.kind === "film" ? step.at.length : 1;
    onView(run && step ? { id: run.errand.id, title: run.errand.title, text: step.text, left: run.left.length, total } : null);
    invalidate();
  };
  const stand = (id: PropId, at: Place) => {
    const o = prop(id);
    o.position.set(at.x, at.feet + (at.y ?? 0.2), at.z);
    // вещи стоят чуть по-разному, но у всех одинаково
    if (id === "poster") o.rotation.y = 0;
    else o.rotation.y = (at.x * 3.7 + at.z * 1.9) % 6.28;
    return o;
  };
  /** Место i готово: вещь поставлена, слова сказаны, дальше — следующий шаг или награда */
  const pass = async (i: number) => {
    if (!run || sending) return;
    const [was, step, goal] = [run, stepOf(run), goals(run).find((g) => g.i === i)];
    if (!goal) return;
    const at = placeOf(goal.at);
    const next = advance(run, i);
    if (!next) {
      const price = priceOf(run);
      if (price > points() && !done().has(run.errand.id)) return note(`Нужно ${price} баллов, а у вас ${points()}. Выполните ещё задания`);
      sending = true;
      const ok = await finish(run.errand.id);
      sending = false;
      if (!ok || disposed || run !== was) return;
    }
    if ("leaves" in step && step.leaves && !isNpc(goal.at)) {
      kept.add(stand(step.leaves, goal.at));
      if (kept.children.length > 40) kept.children[0].removeFromParent();
    }
    if (at) hall.things.burst({ x: at.x, y: at.feet + (isNpc(goal.at) ? 1.2 : (goal.at.y ?? 0.4)) + 0.1, z: at.z }, !next);
    if (step.kind === "use" && was.errand.id === "carols") play("sing");
    if ("says" in step && step.says && (run.left.length === 1 || step.kind === "talk")) {
      const speaker = isNpc(goal.at) ? goal.at : step.kind === "lead" ? step.who : step.kind === "ride" ? (step.who ?? (step.car === 0 ? "ded" : null)) : null;
      if (speaker) tell(speaker, step.says);
      else note(step.says);
    }
    if (step.kind === "ride" && step.who && mine !== null) drop(step.who);
    run = next;
    show();
  };
  /** Пассажир выходит у машины */
  const drop = (id: Npc) => {
    const p = personOf(id);
    const spot = p && exits(cars[mine!]).reverse().find((s) => free(s, floorAt(s, cars[mine!].y)));
    if (p && spot) Object.assign(p.me, { at: spot, feet: floorAt(spot, cars[mine!].y), stays: true });
  };

  const start = (id: Deed) => {
    kept.clear();
    run = begin(id);
    sending = false;
    if (!run) return;
    if (!STUDIO.includes(run.errand)) void summon(false);
    // прохожие возвращаются на улицу, пока их никто не видит, а дедушкина машина — к воротам
    for (const p of people) if (p.me.stays && !p.body?.group.visible) p.me = createPasser(PASSERS[p.who].home);
    const own = run.errand.steps.find((s) => s.kind === "ride" && s.car !== undefined);
    if (own?.kind === "ride" && own.car !== undefined && own.car !== mine && !taken.has(own.car)) {
      cars[own.car] = parkedCar(CARS[own.car]);
      park();
    }
    show();
  };
  const stop = () => {
    run = null;
    show();
  };

  const vector = new THREE.Vector3();
  const drawPasser = (p: Local, now: number, camera: THREE.PerspectiveCamera): boolean => {
    const { body, me } = p;
    if (!body) return false;
    const rides = passenger(run) === p.who && mine !== null;
    const far = Math.hypot(me.at.x - camera.position.x, me.at.z - camera.position.z);
    vector.set(me.at.x, me.feet + 1, me.at.z);
    body.group.visible = !rides && far > 0.45 && far < 45 && hall.sees(vector, 1.3) && hall.shows(vector);
    if (p.speech && performance.now() > p.until) hush(p);
    if (!body.group.visible) return false;
    body.group.position.set(me.at.x, me.feet, me.at.z);
    body.figure.root.rotation.y = me.yaw;
    body.foot.position.y = floorAt(me.at, me.feet) - me.feet + 0.006;
    body.figure.detailed(far < 5);
    const text = Math.min(1, far / 3);
    for (const s of [p.name, p.speech]) s?.scale.set(s.userData.w * text, s.userData.h * text, 1);
    p.name.position.y = 1.9 - 0.06 * text;
    p.name.visible = far < 9;
    if (p.speech) p.speech.position.y = 1.9 + 0.085 * text;
    body.figure.pose(me.way, me.pace, now + me.at.x, { sit: 0, low: 0, air: 0, hold: 0, pray: 0, wave: 0, dir: body.headed(me.at.x, me.at.z, me.yaw), ground: far < 9 ? under(floorAt, me.at, me.yaw, me.feet) : undefined });
    return true;
  };

  return {
    /** модель двора пришла: по красной машине делаем обе свои */
    useCars(sample: THREE.Mesh | undefined) {
      if (!sample || autos.length) return;
      PAINT.forEach((hex) => {
        const root = new THREE.Group();
        const { parts, set } = headlights();
        set(0);
        root.add(painted(sample, hex), ...parts);
        group.add(root);
        autos.push({ root, set, lean: 0, dip: 0 });
      });
      if (walking) park();
    },
    enter() {
      walking = true;
      park();
    },
    start,
    stop,
    view: () => run,
    /** что можно сделать там, где человек стоит */
    offer(me: Me): Offer | null {
      const reach = (at: Spot & { feet: number }, far: number) => {
        if (Math.abs(at.feet - me.feet) > 0.7) return Infinity;
        const s = sight(at, me, me.yaw);
        return s.far < far && (s.ahead > 0.35 || s.far < 0.55) ? s.far : Infinity;
      };
      const step = run && stepOf(run);
      if (run && step && step.label && !sending) {
        const best = goals(run)
          .map((g) => ({ g, at: placeOf(g.at) }))
          .map((o) => ({ ...o, d: o.at ? reach(o.at, isNpc(o.g.at) ? NEAR_NPC : REACH) : Infinity }))
          .reduce((a, b) => (b.d < a.d ? b : a));
        if (best.d < Infinity) {
          const y = isNpc(best.g.at) ? 1.1 : (best.g.at.y ?? 0.4);
          return { kind: isNpc(best.g.at) ? "talk" : "touch", label: step.label, at: new THREE.Vector3(best.at!.x, best.at!.feet + y, best.at!.z), run: () => ("opens" in step && step.opens ? open(step.opens, () => void pass(best.g.i)) : void pass(best.g.i)) };
        }
      }
      if (!run) {
        for (const id of [...WHO, "j", "k"] as const) {
          const at = whereIs(id);
          const errand = at && reach(at, NEAR_NPC) < Infinity ? asksFor(id, done()) : null;
          if (errand)
            return {
              kind: "talk",
              label: errand.steps[0].label,
              at: new THREE.Vector3(at!.x, at!.feet + 1.1, at!.z),
              run() {
                start(errand.id);
                void pass(0);
              },
            };
        }
      }
      if (autos.length && !run?.carry && Math.abs(me.feet + 0.3) < 0.5) {
        const i = cars.findIndex((c, i) => !taken.has(i) && toCar(me, c) < 0.75);
        if (i >= 0) return { kind: "drive", label: "За руль", at: new THREE.Vector3(cars[i].x, cars[i].y + 0.9, cars[i].z), run: () => this.board(i) };
      }
      return null;
    },
    board(i: number) {
      if (follower(run)) return note("Сначала проводите гостя пешком");
      mine = i;
      cars[i].v = 0;
      autos[i].set(1);
      park();
      play("latch");
      note(doorOpen(GATE.key) ? "Поехали! Джойстик вперёд — газ, назад — тормоз и задний ход" : "Поехали! Чтобы открыть ворота, подъедьте к ним и посигнальте");
      invalidate();
    },
    /** выйти из машины; null — двери не открыть, тесно */
    leave(): Spot | null {
      if (mine === null) return null;
      const c = cars[mine];
      parkCars(cars);
      const spot = exits(c).find((p) => free(p, floorAt(p, c.y))) ?? null;
      if (!spot) {
        park();
        return null;
      }
      c.v = 0;
      autos[mine].set(0);
      mine = null;
      park();
      play("latch");
      return spot;
    },
    car: () => (mine === null ? null : cars[mine]),
    carIndex: () => mine,
    /** люди и машины, которых пропускают на дороге */
    road: () => cars,
    /** true — открылись ворота */
    honk(): boolean {
      play("honk");
      const c = mine === null ? null : cars[mine];
      if (!c || !nearGate(c) || doorOpen(GATE.key)) return false;
      setDoor(GATE.key, true);
      return true;
    },
    /** газ и руль; возвращает силу удара */
    drive(dt: number, ahead: number, side: number, walkers: readonly Spot[]): number {
      const c = cars[mine!];
      const v = c.v;
      const block = people.filter((p) => p.body && !(passenger(run) === p.who)).map((p) => p.me.at);
      const hit = drive(c, ahead, side, dt, [...others(), ...hall.traffic()], [...walkers, ...block]);
      const a = autos[mine!];
      if (dt > 0) a.dip += (THREE.MathUtils.clamp((c.v - v) / dt, -9, 9) * 0.0045 - a.dip) * (1 - Math.exp(-dt * 6));
      a.lean += (c.wheel * c.v * 0.012 - a.lean) * (1 - Math.exp(-dt * 6));
      const step = run && stepOf(run);
      if (run && step?.kind === "ride" && !sending) {
        const { bay, car } = step;
        if (bay) {
          if (Math.abs(c.v) < 0.12 && Math.abs(ahead) < 0.1 && inBay(c, bay) && (car === undefined || car === mine)) void pass(0);
        } else for (const g of goals(run)) if (Math.hypot((g.at as Place).x - c.x, (g.at as Place).z - c.z) < RIDE_REACH) void pass(g.i);
      }
      return hit;
    },
    /** машину ведёт другой человек */
    follow(drivers: ReadonlyMap<number, Car & { feet: number }>) {
      let moved = false;
      for (const i of taken) if (!drivers.has(i)) autos[i]?.set(0);
      taken.clear();
      for (const [i, d] of drivers) {
        if (i === mine || !cars[i]) continue;
        taken.add(i);
        autos[i]?.set(1);
        moved ||= Math.hypot(d.x - cars[i].x, d.z - cars[i].z) > 0.005;
        Object.assign(cars[i], { x: d.x, z: d.z, yaw: d.yaw, y: d.feet, v: 0 });
      }
      if (moved) park();
    },
    /** вещь в руках человека: где он стоит и куда повёрнут. Возвращает, где держат руки, в осях фигуры */
    carry(at: Spot, feet: number, yaw: number, hidden: boolean) {
      if (!hands || !handsId) return null;
      hands.visible = !hidden;
      if (hidden) return null;
      return hold(hands, handsId, at, feet, yaw);
    },
    carries: () => handsId !== null,
    /** камера смотрит из eye по look, запись идёт dt секунд; true — нужное место в кадре */
    film(eye: THREE.Vector3, look: THREE.Vector3, dt: number): boolean {
      if (!run || stepOf(run).kind !== "film") return false;
      let aim = false;
      for (const g of goals(run)) {
        const at = g.at as Place;
        if (!inShot(eye, look, { x: at.x, y: at.feet + (at.y ?? 0), z: at.z })) continue;
        aim = true;
        filmed.set(g.i, (filmed.get(g.i) ?? 0) + dt);
        if (filmed.get(g.i)! < FILM.hold) continue;
        void pass(g.i);
        break;
      }
      return aim;
    },
    /** куда идти: расстояние до ближайшего места, поворот от взгляда и разница этажей */
    pointer(me: Me): { far: number; turn: number; level: number } | null {
      if (!run) return null;
      const all = goals(run).flatMap((g) => placeOf(g.at) ?? []);
      if (!all.length) return null;
      const near = all.map((p) => ({ p, d: Math.hypot(p.x - me.x, p.z - me.z) + Math.abs(p.feet - me.feet) * 4 })).reduce((a, b) => (b.d < a.d ? b : a)).p;
      const far = Math.hypot(near.x - me.x, near.z - me.z);
      return { far, turn: Math.atan2(me.x - near.x, me.z - near.z) - me.yaw, level: near.feet - me.feet > 1.5 ? 1 : near.feet - me.feet < -1.5 ? -1 : 0 };
    },
    /** true — что-то на виду движется */
    step(dt: number, now: number, me: Me | null, camera: THREE.PerspectiveCamera, moving: boolean): boolean {
      if (!walking) return false;
      let seen = false;
      const outside = me && me.feet > -1 && me.x < -7 && me.z < 20;
      if (outside || (run && !STUDIO.includes(run.errand))) void summon(false);
      if (me && me.feet < -1) void summon(true);
      for (const p of people) {
        // пока нижнего этажа нет, под ним нет и пола
        if (p.who === "edik" && !p.body) continue;
        for (let left = Math.min(dt, 1); left > 0; left -= 0.05) stepPasser(p.me, PASSERS[p.who].home, PASSERS[p.who].stroll, mine === null ? me : null, Math.min(left, 0.05));
        if (drawPasser(p, moving ? now / 1000 : 0, camera)) seen = true;
      }
      // привели: гость рядом с нужным местом
      const step = run && stepOf(run);
      if (run && step?.kind === "lead" && !sending) {
        const at = whereIs(step.who);
        if (at && Math.abs(at.feet - step.at.feet) < 0.7 && Math.hypot(at.x - step.at.x, at.z - step.at.z) < step.reach) void pass(0);
      }
      if (run && step?.kind === "gear" && hasCamera()) void pass(0);
      const all = run ? goals(run) : [];
      pins.forEach((o, i) => {
        const at = all[i] && placeOf(all[i].at);
        o.visible = false;
        if (!at) return;
        const ride = step?.kind === "ride";
        const y = isNpc(all[i].at) ? 2.12 : ride ? 1.7 : ((all[i].at as Place).y ?? 0.4) + 0.42;
        vector.set(at.x, at.feet + y, at.z);
        const far = vector.distanceTo(camera.position);
        o.visible = hall.shows(vector) && hall.sees(vector, 0.5);
        if (!o.visible) return;
        seen = true;
        o.position.copy(vector);
        if (moving) o.position.y += Math.sin(now / 420 + i) * 0.05;
        o.rotation.y = moving ? now / 900 : 0;
        o.scale.setScalar((ride ? 1.8 : 1) * Math.max(1, Math.min(4, far / 5)));
      });
      desk.visible = hall.shows(vector.set(REGISTER.x, 0.8, REGISTER.z)) && hall.sees(vector, 0.8);
      for (const o of [...kept.children, ...wait.children]) o.visible = hall.sees(o.position, 1) && hall.shows(vector.copy(o.position).setY(o.position.y + 0.3));
      autos.forEach((a, i) => {
        const c = cars[i];
        a.root.visible = hall.shows(vector.set(c.x, c.y + 1, c.z)) && hall.sees(vector, 3);
        a.root.position.set(c.x, c.y, c.z);
        a.root.rotation.set(a.lean, c.yaw + Math.PI / 2, a.dip, "YXZ");
      });
      return seen;
    },
    reset() {
      walking = false;
      run = null;
      mine = null;
      sending = false;
      taken.clear();
      CARS.forEach((c, i) => (cars[i] = parkedCar(c)));
      autos.forEach((a) => a.set(0));
      for (const p of people) {
        p.me = createPasser(PASSERS[p.who].home);
        hush(p);
        if (p.body) p.body.group.visible = false;
      }
      kept.clear();
      pins.forEach((o) => (o.visible = false));
      show();
      autos.forEach((a) => (a.root.visible = false));
      desk.visible = false;
      parkCars([]);
    },
    dispose() {
      disposed = true;
      for (const p of people) {
        hush(p);
        discard(p.name);
        p.body?.group.removeFromParent();
        p.body?.figure.dispose();
        p.body?.kit.dispose();
      }
      group.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        for (const m of [o.material].flat() as (THREE.Material & { map?: THREE.Texture | null })[]) {
          m.map?.dispose();
          m.dispose();
        }
      });
      group.removeFromParent();
      dropProps();
      halo.dispose();
      wool.dispose();
      shadow.geometry.dispose();
      shadow.material.map?.dispose();
      shadow.material.dispose();
    },
  };
}
/** Скорость для указателя на приборах, км/ч */
export const kmh = (v: number) => Math.round(Math.abs(v) * 3.6 * (40 / (DRIVE.fast * 3.6)));
