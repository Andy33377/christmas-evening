import { carMaterial, cockpit, SEAT, buildCar, type CarKind, type CarKit } from "./cars";
import * as THREE from "three";
import { drive, exits, GATE, nearGate, parkedCar, type Driving } from "@/lib/car";
import { advance, asksFor, begin, follower, goals, inBay, passenger, priceOf, REACH, RIDE_REACH, stepOf, waiting, type Run } from "@/lib/game/errand-run";
import { FILM, inShot } from "@/lib/game/camera";
import { BAYS, CARS, isNpc, PASSERS, STUDIO, type Npc, type Place, type PropId, type Studio } from "@/lib/game/errands";
import type { Deed } from "@/lib/game/rules";
import { isLocal, LOCALS, NPCS, type LocalId } from "@/lib/game/npc";
import { createPasser, stepPasser, type Passer } from "@/lib/passer";
import { createBeam, createSkid } from "./car-effects";
import { REGISTER } from "@/lib/venue";
import { doorOpen, floorAt, free, parkCars, setDoor, sight, toCar, type Car, type Spot } from "@/lib/walk";
import { dropProps, hold, prop } from "./errand-props";
import { createHeading, under } from "./gait";
import { solid } from "./gear";
import { footShadow, type HallScene } from "./hall-scene";
import type { Janitor } from "./janitor";
import { caption, discard } from "./others";
import { loadLook } from "./npc-look";
import type { Figure, FigureKit } from "./people";
import { roomTinted } from "./room-light";
import { play } from "./sounds";
import { glowTexture } from "./venue-model";
import { headlights } from "./venue-yard";

/** Что показать человеку о поручении */
export type ErrandView = { id: Deed; title: string; text: string; left: number; total: number };
/** Что можно сделать прямо здесь: touch — дотронуться рукой, drive — сесть за руль */
export type Offer = { kind: "touch" | "talk" | "drive"; label: string; at: THREE.Vector3; run: () => void };
type Me = Spot & { yaw: number; feet: number };
/** Персонажи, за которых сейчас играют люди, и где эти люди. self — кого играет человек с этим телефоном */
export type Cast = { at: ReadonlyMap<Npc, Me>; self: Npc | null };

type Host = {
  hall: HallScene;
  prepare: (o: THREE.Object3D) => Promise<unknown>;
  /** дядя Коля и брат Анатолий, когда придут */
  local: (id: LocalId) => Janitor | undefined;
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

type Who = keyof typeof PASSERS;
const WHO = Object.keys(PASSERS) as Who[];
/** машина дедушки и спорткар: тип, краска и предел скорости на улицах города, м/с */
const PAINT: [CarKind, number, number][] = [["sedan", 0xa8895a, 38], ["sport", 0xb3121f, 69.5]];
/** Столько мест бывает в одном шаге */
const PINS = 6;
const NEAR_NPC = 2;

/** Кузов красной машины из модели двора перекрашивается; фары, стёкла и снег остаются как были */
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
  const skid = createSkid();
  hall.scene.add(skid.group);
  const beam = createBeam();
  /** стоп-сигналы и фары своей машины: null — никакой */
  let lit: { i: number; brake: boolean } | null = null;
  const lamps = (i: number | null, brake = false) => {
    if (lit?.i === i && lit.brake === brake) return;
    const tail = (at: number, on: boolean) => autos[at]?.root.traverse((o) => void (o.name === "tail" && ((o as THREE.Mesh).material = carMaterial(on ? "brake" : "tail", 0))));
    if (lit && lit.i !== i) tail(lit.i, false);
    lit = i === null || !autos[i] ? null : { i, brake };
    if (!lit) return void beam.mesh.removeFromParent();
    tail(lit.i, brake);
    autos[lit.i].root.add(beam.mesh);
  };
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
  type Local = { who: Who; me: Passer; body: Body | null; asked: boolean; /** его играет человек: своей фигуры не видно */ real: boolean; name: THREE.Sprite; speech: THREE.Sprite | null; until: number };
  const shadow = footShadow();
  const people: Local[] = WHO.map((who) => ({ who, me: createPasser(PASSERS[who].home), body: null, asked: false, real: false, name: caption(PASSERS[who].name, false), speech: null, until: 0 }));
  /** below — Эдик внизу, остальные на улице: каждого грузим, только когда к нему идут */
  const summon = async (below: boolean) => {
    for (const p of people) {
      if (p.asked || (p.who === "edik") !== below) continue;
      p.asked = true;
      try {
        const kit = await loadLook(p.who);
        const figure = kit.make();
        const g = new THREE.Group();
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
  let cast: Cast = { at: new Map(), self: null };
  /** гостя ведут или везут: живой человек за другим не пойдёт, поэтому на это время персонаж снова свой у каждого */
  const escorted = (id: Npc) => !!run?.errand.steps.some((s) => (s.kind === "lead" || s.kind === "ride") && s.who === id);
  const recast = () => {
    for (const p of people) {
      const at = cast.at.get(p.who);
      if (at && !escorted(p.who)) {
        // стоит там же, где человек: туда ведёт указатель, оттуда персонаж и пойдёт, если его позовут с собой
        p.me = { ...createPasser(PASSERS[p.who].home), at: { x: at.x, z: at.z }, feet: at.feet, yaw: at.yaw };
        p.real = true;
      } else if (p.real) {
        p.real = false;
        if (!at) p.me = createPasser(PASSERS[p.who].home);
      }
    }
  };
  const tell = (id: Npc, text?: string) => {
    if (!text) return;
    if (cast.at.has(id) && !(personOf(id) && !personOf(id)!.real)) return note(`${NPCS[id].name}: ${text}`);
    if (isLocal(id)) return local(id)?.tell(text);
    const p = personOf(id)!;
    hush(p);
    p.speech = caption(text, true);
    p.until = performance.now() + 3500 + text.length * 55;
    if (p.body) p.body.group.add(p.speech);
    else note(`${PASSERS[id as Who].name}: ${text}`);
  };
  const whereIs = (id: Npc): (Spot & { feet: number }) | null => {
    if (isLocal(id)) return cast.at.get(id) ?? local(id)?.place() ?? null;
    const { me } = personOf(id)!;
    return { ...me.at, feet: me.feet };
  };
  const placeOf = (at: Place | Npc) => (isNpc(at) ? whereIs(at) : at);

  // --- машины ---
  type Auto = { root: THREE.Group; set: (k: number) => void; lean: number; dip: number; inside: ReturnType<typeof cockpit>; seat: (typeof SEAT)["sedan"] };
  const autos: Auto[] = [];
  /** сижу рядом с водителем: машину не веду */
  let riding = false;
  /** где уже есть пассажир */
  let seated: ReadonlySet<number> = new Set();
  /** где и когда пассажир последний раз мерил скорость */
  let mark = { x: 0, z: 0, at: 0, speed: 0 };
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

  /** met — человек стоит рядом с тем, кто просит */
  const start = (id: Deed, met = false) => {
    kept.clear();
    run = begin(id);
    sending = false;
    if (!run) return;
    // за персонажа играет человек, а гостя придётся вести: встречаем его на обычном месте
    if (!met) for (const p of people) if (p.real && escorted(p.who)) p.me = createPasser(PASSERS[p.who].home);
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
    if (p.real) {
      hush(p);
      return (body.group.visible = false);
    }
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
    useCars(kit: CarKit | null) {
      if (!kit || autos.length) return;
      PAINT.forEach(([kind, hex]) => {
        const root = new THREE.Group();
        const { parts, set } = headlights();
        set(0);
        root.add(buildCar(kit, kind, hex), ...parts);
        group.add(root);
        const inside = cockpit(kind as "sedan" | "sport");
        root.add(inside.group);
        autos.push({ root, set, lean: 0, dip: 0, inside, seat: SEAT[kind as "sedan" | "sport"] });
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
        for (const id of [...WHO, ...LOCALS]) {
          if (id === cast.self) continue;
          const at = whereIs(id);
          const errand = at && reach(at, NEAR_NPC) < Infinity ? asksFor(id, done()) : null;
          if (errand)
            return {
              kind: "talk",
              label: errand.steps[0].label,
              at: new THREE.Vector3(at!.x, at!.feet + 1.1, at!.z),
              run() {
                start(errand.id, true);
                void pass(0);
              },
            };
        }
      }
      if (autos.length && !run?.carry && Math.abs(me.feet + 0.3) < 0.5) {
        const i = cars.findIndex((c, i) => !(taken.has(i) && seated.has(i)) && toCar(me, c) < 0.75);
        if (i >= 0) return { kind: "drive", label: taken.has(i) ? "Сесть рядом" : "За руль", at: new THREE.Vector3(cars[i].x, cars[i].y + 0.9, cars[i].z), run: () => this.board(i) };
      }
      return null;
    },
    board(i: number) {
      if (follower(run)) return note("Сначала проводите гостя пешком");
      mine = i;
      riding = taken.has(i);
      if (riding) {
        mark = { x: cars[i].x, z: cars[i].z, at: performance.now(), speed: 0 };
        play("latch");
        note("Вы пассажир. Водитель везёт — оглядывайтесь");
        return invalidate();
      }
      cars[i].v = 0;
      autos[i].set(1);
      park();
      play("latch");
      note(doorOpen(GATE.key) ? "Поехали! Назад — кнопкой «Вперёд / Назад»" : "Поехали! Чтобы открыть ворота, подъедьте к ним и посигнальте");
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
      if (!riding) {
        c.v = 0;
        autos[mine].set(0);
      }
      lamps(null);
      this.cabin(false);
      riding = false;
      c.lat = 0;
      skid.step(null, 10);
      mine = null;
      park();
      play("latch");
      return spot;
    },
    car: () => (mine === null ? null : cars[mine]),
    carIndex: () => mine,
    riding: () => riding,
    /** глаза в салоне: водитель слева от середины, пассажир справа */
    eye(): THREE.Vector3 {
      const [c, a] = [cars[mine!], autos[mine!]];
      const side = riding ? 0.38 : -0.38;
      const [sin, cos] = [Math.sin(c.yaw), Math.cos(c.yaw)];
      return new THREE.Vector3(c.x - a.seat.eye * sin + side * cos, c.y + a.seat.up, c.z - a.seat.eye * cos - side * sin);
    },
    /** вид из салона: стёкла своей машины убираем, показываем панель и руль */
    cabin(inside: boolean, steer = 0) {
      autos.forEach((a, i) => {
        const on = inside && i === mine;
        a.inside.group.visible = on;
        a.inside.wheel.rotation.x = -steer * 4;
        a.root.traverse((o) => void (o.name === "glass" && (o.visible = !on)));
      });
    },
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
    drive(dt: number, ahead: number, side: number, walkers: readonly Spot[], brake = false): number {
      const c = cars[mine!];
      const v = c.v;
      const block = people.filter((p) => p.body && !p.real && !(passenger(run) === p.who)).map((p) => p.me.at);
      const hit = drive(c, ahead, side, dt, [...others(), ...hall.traffic()], [...walkers, ...block], PAINT[mine!][2], brake);
      const a = autos[mine!];
      if (dt > 0) a.dip += (THREE.MathUtils.clamp((c.v - v) / dt, -9, 9) * 0.0045 - a.dip) * (1 - Math.exp(-dt * 6));
      a.lean += (THREE.MathUtils.clamp(c.wheel * c.v * 0.012 + c.lat * 0.007, -0.09, 0.09) - a.lean) * (1 - Math.exp(-dt * 6));
      lamps(mine, brake || ahead * c.v < -0.1);
      skid.step(c, dt);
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
    follow(drivers: ReadonlyMap<number, Car & { feet: number }>, riders: ReadonlySet<number> = new Set()) {
      let moved = false;
      seated = riders;
      const now = performance.now();
      for (const i of taken) if (!drivers.has(i)) autos[i]?.set(0);
      taken.clear();
      for (const [i, d] of drivers) {
        if ((i === mine && !riding) || !cars[i]) continue;
        taken.add(i);
        autos[i]?.set(1);
        moved ||= Math.hypot(d.x - cars[i].x, d.z - cars[i].z) > 0.005;
        // скорость чужой машины — по пройденному за четверть секунды: по ней пассажир видит спидометр и слышит мотор
        if (i === mine && now - mark.at >= 250) mark = { x: d.x, z: d.z, at: now, speed: Math.min(70, Math.hypot(d.x - mark.x, d.z - mark.z) / Math.max(0.25, (now - mark.at) / 1000)) };
        Object.assign(cars[i], { x: d.x, z: d.z, yaw: d.yaw, y: d.feet, v: i === mine ? mark.speed : 0 });
      }
      // водитель вышел — машина стоит
      if (riding && mine !== null && !drivers.has(mine)) cars[mine].v = 0;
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
    step(dt: number, now: number, me: Me | null, camera: THREE.PerspectiveCamera, moving: boolean, now_: Cast): boolean {
      if (!walking) return false;
      cast = now_;
      recast();
      let seen = false;
      const outside = me && me.feet > -1 && (me.z > 17.5 || me.x < -7);
      if (outside || (run && !STUDIO.includes(run.errand))) void summon(false);
      if (me && me.feet < -1) void summon(true);
      for (const p of people) {
        // пока нижнего этажа нет, под ним нет и пола
        if (p.who === "edik" && !p.body) continue;
        if (!p.real) for (let left = Math.min(dt, 1); left > 0; left -= 0.05) stepPasser(p.me, PASSERS[p.who].home, PASSERS[p.who].stroll, mine === null ? me : null, Math.min(left, 0.05));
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
      this.cabin(false);
      lamps(null);
      riding = false;
      seated = new Set();
      mine = null;
      sending = false;
      taken.clear();
      CARS.forEach((c, i) => (cars[i] = parkedCar(c)));
      autos.forEach((a) => a.set(0));
      cast = { at: new Map(), self: null };
      for (const p of people) {
        p.me = createPasser(PASSERS[p.who].home);
        p.real = false;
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
      skid.group.removeFromParent();
      skid.dispose();
      lamps(null);
      beam.dispose();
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
      shadow.geometry.dispose();
      shadow.material.map?.dispose();
      shadow.material.dispose();
    },
  };
}
/** Скорость для указателя на приборах, км/ч */
export const kmh = (v: number) => Math.round(Math.abs(v) * 3.6);
