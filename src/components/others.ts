import * as THREE from "three";
import type { Online, Other } from "@/lib/online/client";
import { DRIVER, PASSENGER, PHRASES, SALAM } from "@/lib/online/protocol";
import { GEAR } from "@/lib/shop/items";
import type { Look } from "@/lib/game/npc";
import { astray, carryChair, floorAt, LIFT, looseChair, placeAt, putChair, type Loose } from "@/lib/walk";
import { createHeading, under } from "./gait";
import { footShadow, type HallScene } from "./hall-scene";
import { dealPose } from "./gift";
import { hugAt, SHAKE_MS, SHAKE_REACH, shakeAt } from "./hug";
import { heldAt, prop } from "./errand-props";
import { loadLook } from "./npc-look";
import type { Figure, FigureKit } from "./people";

/** Другие люди на общей прогулке: фигуры, имена над головой и фразы. Рисуются только те, кто в кадре. */
export type Others = {
  /** расставить всех на момент now (мс); true — кто-то движется, нужен следующий кадр */
  step(online: Online, now: number, camera: THREE.PerspectiveCamera, you: You | null): boolean;
  /** я жму руку этому человеку */
  shake(id: number, now: number): void;
  /** где сейчас стоит человек */
  where(id: number): { x: number; z: number; feet: number } | null;
  /** кто ближе всех на том же этаже, но не дальше reach, м */
  nearest(x: number, z: number, feet: number, reach: number): number | null;
  /** в кого попал луч, не дальше reach, м */
  at(ray: THREE.Ray, reach: number): number | null;
  /** стул занят другим человеком на прогулке */
  sitsOn(seatId: string): boolean;
  /** кто на нём сидит */
  sitter(seatId: string): number | null;
  /** кто какую машину ведёт и где она */
  drivers: Map<number, { x: number; z: number; feet: number; yaw: number }>;
  riders: ReadonlySet<number>;
  /** кто какой стул несёт; 0 — дядя Коля */
  loads: Map<number, Loose>;
  /** у кого в руке камера студии */
  filming: ReadonlySet<number>;
  /** где все сейчас стоят */
  people(): { x: number; z: number; feet: number; yaw: number; pray: number; seat: number }[];
  clear(): void;
  dispose(): void;
};

/** Тот, кто смотрит: free — стоит и ничем не занят, ему можно пожать руку */
export type You = { x: number; z: number; feet: number; free: boolean };

/** Две точки рукопожатия в осях фигуры: сошедшиеся ладони и плечо друга. me и pal — где стоят, yaw — куда смотрит фигура */
export function shakePoints(me: { x: number; z: number; feet: number }, yaw: number, pal: { x: number; z: number; feet: number }, y: number) {
  const [dx, dz, dy] = [pal.x - me.x, pal.z - me.z, pal.feet - me.feet];
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const local = (x: number, z: number, h: number) => new THREE.Vector3(x * cos - z * sin, h, x * sin + z * cos);
  const at = local(dx / 2, dz / 2, 1.04 + dy / 2 + y);
  const far = Math.hypot(dx, dz) || 1;
  // правое плечо друга — слева от меня
  const to = local(dx, dz, 1.35 + dy).add(new THREE.Vector3(-0.23, 0, 0.05));
  // далеко друг от друга руки не тянутся
  return { at, pal: to, near: 1 - THREE.MathUtils.smoothstep(far, 1.1, 1.45) };
}

/** Сколько висит сообщение: длинное дольше */
const speechMs = (text: string) => 4000 + text.length * 60;
/** Строка сообщения над головой, знаков */
const LINE = 24;
const WAVE_MS = 1700;
/** Подробная фигура — нескольким ближайшим, не дальше этого */
const NEAR_M = 4;
const NEAR_MOST = 4;
/** Имена читаются до этого расстояния */
const NAME_M = 9;
/** Ближе этого надписи больше не растут на экране */
const TEXT_M = 3;

/** Длинное сообщение — в несколько строк; слово длиннее строки режется */
export function wrap(text: string, most = LINE): string[] {
  const lines = [""];
  for (const word of text.split(" ").flatMap((w) => [...w].reduce<string[]>((a, c) => (([...a[a.length - 1]].length < most ? (a[a.length - 1] += c) : a.push(c)), a), [""]))) {
    const last = lines.length - 1;
    if (!lines[last]) lines[last] = word;
    else if ([...lines[last]].length + 1 + [...word].length <= most) lines[last] += ` ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** Надпись на плашке, всегда лицом к камере */
export function caption(text: string, speech: boolean): THREE.Sprite {
  const px = 44;
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  const font = `600 ${px}px system-ui, sans-serif`;
  ctx.font = font;
  const lines = speech ? wrap(text, text.length > 72 ? 32 : LINE) : [text];
  const row = px * 1.2;
  c.width = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width))) + px * 1.3;
  c.height = Math.ceil(px * 0.5 + row * lines.length);
  ctx.font = font;
  ctx.fillStyle = speech ? "#f6efe0" : "rgba(16,23,19,.72)";
  ctx.beginPath();
  ctx.roundRect(0, 0, c.width, c.height, px * 0.85);
  ctx.fill();
  ctx.fillStyle = speech ? "#101713" : "#f6efe0";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((l, i) => ctx.fillText(l, c.width / 2, px * 0.28 + row * (i + 0.5)));
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const o = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, fog: false }));
  const h = (speech ? 0.17 : 0.12) * (c.height / (px * 1.7));
  o.userData = { w: (h * c.width) / c.height, h };
  o.center.set(0.5, 0); // растёт вверх от головы
  o.renderOrder = 6;
  return o;
}
export const discard = (o: THREE.Sprite) => {
  o.removeFromParent();
  o.material.map?.dispose();
  o.material.dispose();
};

type Body = {
  /** камера студии в руке */
  cam: THREE.Object3D | null;
  hero: Look; figure: Figure; group: THREE.Group; name: THREE.Sprite | null; speech: THREE.Sprite | null; phrase: Other["said"];
  way: number; pace: number; x: number; z: number; feet: number; yaw: number; pray: number; seat: number; wear: number;
  headed: ReturnType<typeof createHeading>;
  /** с кем здоровается: номер человека или «me» — со мной */
  shake: { with: number | "me"; at: number } | null;
};

/** prepare — заранее собрать материалы фигуры, чтобы её появление не подвесило кадр; onReady — фигуры загрузились */
export function createOthers(hall: HallScene, prepare: (o: THREE.Object3D) => Promise<unknown>, onReady: () => void, /** человек рядом сказал мне «Салам» */ onSalam: (id: number) => void): Others {
  const kits = new Map<Look, FigureKit | null>();
  const bodies = new Map<number, Body>();
  let taken = new Map<string, number>();
  const loads: Others["loads"] = new Map();
  const drivers: Others["drivers"] = new Map();
  /** в каких машинах кто-то уже сидит рядом с водителем */
  const riders = new Set<number>();
  /** где руки держат стул, в осях фигуры */
  const carried = { L: new THREE.Vector3(), R: new THREE.Vector3(), k: { L: 1, R: 1 } };
  let last = 0;
  let disposed = false;
  const at = new THREE.Vector3();
  const spot = footShadow();

  const kit = (hero: Look) => {
    const has = kits.get(hero);
    if (has !== undefined) return has;
    kits.set(hero, null);
    loadLook(hero).then(
      async (k) => {
        if (disposed) return k.dispose();
        await prepare(k.sample);
        if (disposed) return k.dispose();
        kits.set(hero, k);
        onReady();
      },
      () => void setTimeout(() => kits.delete(hero), 5000), // сеть подвела — попробуем чуть позже
    );
    return null;
  };
  const remove = (id: number) => {
    const b = bodies.get(id);
    if (!b) return;
    if (b.seat >= 0) hall.pullChair(placeAt(b.seat)!, 0);
    b.group.removeFromParent();
    b.figure.dispose();
    for (const s of [b.name, b.speech]) if (s) discard(s);
    bodies.delete(id);
  };
  const build = (o: Other, k: FigureKit): Body => {
    const figure = k.make();
    const group = new THREE.Group();
    const foot = new THREE.Mesh(spot.geometry, spot.material);
    foot.name = "foot";
    group.add(figure.root, foot);
    const name = o.name ? caption(o.name, false) : null;
    if (name) group.add(name);
    hall.scene.add(group);
    const b: Body = { cam: null, hero: o.hero, figure, group, name, speech: null, phrase: null, way: 0, pace: 0, x: NaN, z: NaN, feet: 0, yaw: 0, pray: 0, seat: -1, wear: 0, headed: createHeading(), shake: null };
    bodies.set(o.id, b);
    return b;
  };

  return {
    loads,
    drivers,
    riders,
    filming: new Set<number>(),
    step(online, now, camera, you) {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      let busy = false;
      const seats = new Map<string, number>();
      const close: { b: Body; d: number }[] = [];
      drivers.clear();
      riders.clear();
      for (const id of bodies.keys()) if (!online.others.has(id)) remove(id);
      for (const o of online.others.values()) {
        const where = o.track.at(now);
        if (!where) continue;
        const { pose, moving } = where;
        busy ||= moving;
        let b = bodies.get(o.id);
        if (b && b.hero !== o.hero) {
          if (!kit(o.hero)) continue;
          remove(o.id);
          b = undefined;
        }
        if (!b) {
          const k = kit(o.hero);
          if (!k) continue;
          b = build(o, k);
        }
        // шаги считаются по пройденному пути, поэтому ноги не скользят
        const gone = Number.isNaN(b.x) ? 0 : Math.hypot(pose.x - b.x, pose.z - b.z);
        [b.x, b.z, b.feet, b.yaw, b.pray] = [pose.x, pose.z, pose.feet, pose.yaw, pose.pray];
        if (gone < 1) b.way += gone * (1 - pose.sit);
        if (dt) b.pace = THREE.MathUtils.damp(b.pace, Math.min(2.5, gone / dt) * (1 - pose.sit), 10, dt);
        if (b.pace > 0.03) busy = true;
        // стул отодвигается вместе с человеком
        const sits = placeAt(pose.seat);
        const seat = sits ? pose.seat : -1;
        if (seat !== b.seat && b.seat >= 0) hall.pullChair(placeAt(b.seat)!, 0);
        if (sits) {
          // без общих вещей человек сел на стул, который здесь сдвинут: у него самого стул на месте
          const chair = online.shared ? undefined : looseChair(sits);
          if (chair && astray(chair)) putChair(chair, chair.home, true);
          if (moving || seat !== b.seat) hall.pullChair(sits, pose.out);
          seats.set(sits, o.id);
        }
        b.seat = seat;
        const drives = pose.seat >= DRIVER;
        if (pose.seat >= PASSENGER) riders.add(pose.seat - PASSENGER);
        else if (drives) drivers.set(pose.seat - DRIVER, pose);
        b.figure.root.visible = !drives; // из машины видно только имя
        if (o.said !== b.phrase) {
          if (b.speech) discard(b.speech);
          b.phrase = o.said;
          b.speech = o.said && caption(o.said.text, true);
          if (b.speech) b.group.add(b.speech);
          // «Салам» — это рукопожатие с тем, кто ближе всех: так его видят и сами двое, и все вокруг
          if (o.said?.text === PHRASES[SALAM] && now - o.said.at < 700 && !b.shake && b.seat < 0) {
            let [pal, least] = [null as number | "me" | null, SHAKE_REACH];
            for (const [id, q] of bodies) {
              const d = Math.hypot(q.x - b.x, q.z - b.z);
              if (id !== o.id && q.seat < 0 && !q.shake && Math.abs(q.feet - b.feet) < 0.5 && d < least) [pal, least] = [id, d];
            }
            if (you?.free && Math.abs(you.feet - b.feet) < 0.5 && Math.hypot(you.x - b.x, you.z - b.z) < least) pal = "me";
            if (pal !== null) b.shake = { with: pal, at: now };
            if (pal === "me") onSalam(o.id);
            else if (pal !== null) bodies.get(pal)!.shake = { with: o.id, at: now };
          }
        }
        if (b.shake && now - b.shake.at > SHAKE_MS) b.shake = null;
        const heard = o.said ? now - o.said.at : Infinity;
        if (b.speech && heard > speechMs(o.said?.text ?? "")) {
          discard(b.speech);
          b.speech = null;
        }
        if (b.speech) busy = true;

        // стул, который он несёт, — перед ним
        const load = loads.get(o.id);
        if (load) {
          carryChair(load, pose, pose.yaw, pose.feet);
          const off = Math.hypot(load.x - pose.x, load.z - pose.z) - load.d / 2;
          for (const s of ["L", "R"] as const) carried[s].set((s === "L" ? -1 : 1) * (load.w / 2 - 0.03), 0.66 + LIFT, -Math.max(0.2, off));
        }
        const far = Math.hypot(pose.x - camera.position.x, pose.z - camera.position.z, Math.max(0, Math.abs(pose.feet + 1.2 - camera.position.y) - 1));
        at.set(pose.x, pose.feet + 1.05, pose.z);
        // вплотную фигура закрыла бы весь экран изнутри
        b.group.visible = far > 0.45 && hall.sees(at, 1.3) && hall.shows(at);
        if (!b.group.visible) continue;
        close.push({ b, d: far });
        b.group.position.set(pose.x, pose.feet, pose.z);
        b.figure.root.rotation.y = pose.yaw;
        const foot = b.group.getObjectByName("foot")!;
        foot.position.y = floorAt(pose, pose.feet) - pose.feet + 0.006;
        foot.visible = !drives;
        const top = drives ? 1.75 : 1.86 - pose.sit * 0.44 - pose.low * 0.45 - pose.kneel * 0.45;
        if (b.wear !== o.wear) b.figure.wear((b.wear = o.wear));
        const hug = hugAt(now - o.hugged);
        busy ||= hug > 0 || !!(b.wear & GEAR.sparkler);
        const text = Math.min(1, far / TEXT_M);
        for (const s of [b.name, b.speech]) s?.scale.set(s.userData.w * text, s.userData.h * text, 1);
        if (b.name) {
          b.name.position.y = top - 0.06 * text;
          b.name.visible = far < NAME_M;
        }
        if (b.speech) b.speech.position.y = top + (b.name ? 0.085 : -0.055) * text;
        const pal = b.shake && (b.shake.with === "me" ? you : bodies.get(b.shake.with));
        const grip = b.shake && pal ? shakeAt(now - b.shake.at) : null;
        const meets = grip?.k && pal ? shakePoints(b, pose.yaw, pal, grip.y) : null;
        busy ||= !!b.shake;
        // дарит вещь, делает предложение или принимает
        const deal = online.deals.get(o.id) ?? [...online.deals.values()].find((d) => d.to === o.id && d.state === "yes");
        const giver = deal && (online.deals.get(o.id) === deal ? o.id : [...online.deals].find(([, d]) => d === deal)![0]);
        const other = deal && (giver === o.id ? deal.to : giver);
        const mate = deal && (other === online.me ? you : bodies.get(other!));
        const gift = deal && mate ? dealPose(deal, giver === o.id ? "give" : "take", now, b, pose.yaw, mate) : null;
        busy ||= !!deal;
        const wave = !b.shake && heard < WAVE_MS && pose.pray < 0.1 ? THREE.MathUtils.smoothstep(Math.min(heard, WAVE_MS - heard), 0, 300) : 0;
        const films = this.filming.has(o.id) && !load && !drives && !deal && !b.shake && !hug && pose.sit < 0.1 && pose.pray < 0.05 && pose.hold < 0.05;
        const inHand = films ? heldAt("camera") : null;
        if (inHand && !b.cam) b.figure.root.add((b.cam = prop("camera")));
        if (b.cam) b.cam.visible = films;
        if (inHand) b.cam!.position.set(inHand.at[0], inHand.at[1] - pose.low * 0.3, inHand.at[2]);
        b.figure.pose(b.way, b.pace, now / 1000 + o.id * 1.7, { sit: pose.sit, low: pose.low * (pose.air ? 0 : 1), air: pose.air ? 1 : 0, hold: pose.hold, pray: pose.pray, wave, kneel: pose.kneel, hug, grasp: load ? carried : inHand?.grips, shake: meets && grip ? { ...grip, ...meets, k: grip.k * meets.near, pat: grip.pat * meets.near } : undefined, dir: b.headed(pose.x, pose.z, pose.yaw), ground: far < 9 && !pose.air ? under(floorAt, pose, pose.yaw, pose.feet) : undefined, ...(gift && { ...gift, kneel: Math.max(pose.kneel, gift.kneel ?? 0) }) });
      }
      close.sort((a, b) => a.d - b.d).forEach(({ b, d }, i) => b.figure.detailed(i < NEAR_MOST && d < NEAR_M));
      taken = seats;
      return busy;
    },
    shake(id, now) {
      const b = bodies.get(id);
      if (b) b.shake = { with: "me", at: now };
    },
    sitsOn: (id) => taken.has(id),
    sitter: (id) => taken.get(id) ?? null,
    people: () => [...bodies.values()].filter((b) => !Number.isNaN(b.x)).map(({ x, z, feet, yaw, pray, seat }) => ({ x, z, feet, yaw, pray, seat })),
    where(id) {
      const b = bodies.get(id);
      return b && !Number.isNaN(b.x) ? { x: b.x, z: b.z, feet: b.feet } : null;
    },
    nearest(x, z, feet, reach) {
      let [best, least] = [null as number | null, reach];
      for (const [id, b] of bodies) {
        if (b.seat >= 0 || !b.figure.root.visible || Math.abs(b.feet - feet) > 0.5) continue; // сидящего не обнять
        const d = Math.hypot(b.x - x, b.z - z);
        if (d < least) [best, least] = [id, d];
      }
      return best;
    },
    at(ray, reach) {
      let [best, least] = [null as number | null, reach];
      for (const [id, b] of bodies) {
        if (!b.group.visible) continue;
        const { x, y, z } = b.group.position;
        const d = Math.hypot(ray.origin.x - x, ray.origin.z - z);
        if (d < least && ray.distanceSqToSegment(new THREE.Vector3(x, y + 0.2, z), new THREE.Vector3(x, y + 1.75, z)) < 0.3 ** 2) [best, least] = [id, d];
      }
      return best;
    },
    clear() {
      for (const id of [...bodies.keys()]) remove(id);
      taken.clear();
      loads.clear();
      drivers.clear();
      riders.clear();
      last = 0;
    },
    dispose() {
      disposed = true;
      this.clear();
      kits.forEach((k) => k?.dispose());
      spot.geometry.dispose();
      spot.material.map?.dispose();
      spot.material.dispose();
    },
  };
}
