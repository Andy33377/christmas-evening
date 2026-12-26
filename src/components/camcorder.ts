import * as THREE from "three";
import { CAMERA_FLAG, cameraMark, CAMERAS, FILM, FRAMES, holderOf, TABLE_REACH } from "@/lib/game/camera";
import { haptic } from "@/lib/telegram/webapp-client";
import { sight, type Spot } from "@/lib/walk";
import { hold, prop } from "./errand-props";
import type { Offer } from "./errand-scene";
import type { HallScene } from "./hall-scene";
import { play } from "./sounds";

/** Запись: кадры лежат рядами на одной картинке */
export type Clip = { id: number; sheet: HTMLCanvasElement; frames: number };
/** have — камера в инвентаре, hand — в руке, finder — человек смотрит в неё, rec — идёт запись, aim — нужное место в кадре */
export type CamView = { have: boolean; hand: boolean; finder: boolean; rec: boolean; aim: boolean; clips: readonly Clip[] };
export const NO_CAMERA: CamView = { have: false, hand: false, finder: false, rec: false, aim: false, clips: [] };

type Host = {
  hall: HallScene;
  note: (text: string) => void;
  onView: (view: CamView) => void;
  /** что снимают: место в кадре? dt — сколько секунд запись уже идёт с прошлого раза, 0 — человек только целится */
  film: (eye: THREE.Vector3, look: THREE.Vector3, dt: number) => boolean;
  /** сказать остальным; связи нет — ничего не делает */
  send: (key: number, value: number) => void;
  /** мой номер на сервере прогулки и номера остальных */
  me: () => number | null;
  others: () => Iterable<number>;
};
/** Двое взяли одну камеру разом: столько ждём последнего слова сервера, мс */
const DISPUTE_MS = 1200;

export type Camcorder = ReturnType<typeof createCamcorder>;

/** Камеры студии: лежат на столе, в руках у людей; запись собирается из мелких копий кадра, поэтому прогулка не тормозит */
export function createCamcorder({ hall, note, onView, film, send, me, others }: Host) {
  const group = new THREE.Group();
  hall.scene.add(group);
  const table = CAMERAS.map((c) => {
    const o = prop("camera");
    o.position.set(c.x, c.feet + c.y, c.z);
    o.rotation.y = c.yaw;
    o.visible = false;
    group.add(o);
    return o;
  });
  const mineMesh = prop("camera");
  mineMesh.visible = false;
  group.add(mineMesh);

  let view = NO_CAMERA;
  const change = (part: Partial<CamView>) => {
    if (Object.entries(part).every(([k, v]) => view[k as keyof CamView] === v)) return;
    onView((view = { ...view, ...part }));
  };
  const known = new Map<number, number>();
  /** какую камеру держу я */
  let mine: number | null = null;
  let disputed = 0;
  let ids = 0;
  let reel: { sheet: HTMLCanvasElement; ctx: CanvasRenderingContext2D; frames: number; from: number; at: number } | null = null;

  const holder = (i: number) => holderOf(known.get(i), others());
  const isFree = (i: number) => i !== mine && !holder(i);
  const tell = (i: number, value: number) => {
    known.set(i, value);
    if (me() !== null) send(CAMERA_FLAG + i, value);
  };
  const mark = () => cameraMark(me() ?? 0, view.hand);
  const cut = () => {
    if (!reel) return;
    const { sheet, frames } = reel;
    reel = null;
    play("beep");
    change({ rec: false, clips: frames > 1 ? [...view.clips, { id: ++ids, sheet, frames }] : view.clips });
  };
  const drop = () => {
    cut();
    mine = null;
    disputed = 0;
    change({ have: false, hand: false, finder: false, aim: false });
  };
  const take = () => {
    const i = CAMERAS.findIndex((_, k) => isFree(k));
    if (i < 0) return note("Все камеры на руках. Подождите, пока кто-нибудь вернёт свою");
    mine = i;
    disputed = 0;
    change({ have: true, hand: true });
    tell(i, mark());
    note(`Камера у вас. Плёнки на ${FILM.clips} записей. Убрать её можно в инвентаре`);
  };
  const giveBack = () => {
    if (mine === null) return;
    const i = mine;
    drop();
    tell(i, 0);
  };

  return {
    view: () => view,
    take,
    giveBack,
    /** достать или убрать в инвентарь */
    hand(yes: boolean) {
      if (mine === null) return;
      if (!yes) cut();
      change({ hand: yes, ...(yes ? {} : { finder: false, aim: false }) });
      tell(mine, mark());
    },
    finder(yes: boolean) {
      if (mine === null || (yes && !view.hand)) return;
      if (!yes) cut();
      change({ finder: yes, aim: false });
    },
    /** начать запись или остановить */
    record() {
      if (reel) return cut();
      if (!view.finder) return;
      if (view.clips.length >= FILM.clips) return note("Плёнка кончилась. Удалите лишнюю запись в инвентаре");
      const sheet = document.createElement("canvas");
      [sheet.width, sheet.height] = [FILM.w * FILM.cols, FILM.h * Math.ceil(FRAMES / FILM.cols)];
      const ctx = sheet.getContext("2d");
      if (!ctx) return note("Этот телефон не умеет записывать");
      reel = { sheet, ctx, frames: 0, from: 0, at: 0 };
      play("beep");
      haptic("tap");
      change({ rec: true });
    },
    erase: (id: number) => change({ clips: view.clips.filter((c) => c.id !== id) }),
    /** сразу после отрисовки кадра: в это время картинка ещё на холсте. true — идёт запись */
    shoot(canvas: HTMLCanvasElement, now: number, eye: THREE.Vector3, look: THREE.Vector3): boolean {
      if (!view.finder) return false;
      if (reel && !reel.from) reel.from = reel.at = now;
      const dt = reel ? Math.min(0.25, (now - reel.at) / 1000) : 0;
      const aim = film(eye, look, dt);
      if (reel) {
        reel.at = now;
        if (now - reel.from >= (reel.frames * 1000) / FILM.fps) {
          const w = Math.min(canvas.width, (canvas.height * FILM.w) / FILM.h);
          const h = (w * FILM.h) / FILM.w;
          const n = reel.frames++;
          reel.ctx.drawImage(canvas, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h, (n % FILM.cols) * FILM.w, Math.floor(n / FILM.cols) * FILM.h, FILM.w, FILM.h);
        }
        if (reel.frames >= FRAMES) cut();
      }
      change({ aim });
      return !!reel;
    },
    /** у стола: взять или вернуть */
    offer(at: Spot & { yaw: number; feet: number }): Offer | null {
      if (view.finder || Math.abs(at.feet - CAMERAS[0].feet) > 0.7) return null;
      const spots = CAMERAS.map((c, i) => ({ c, i, s: sight(c, at, at.yaw) })).filter(({ s }) => s.far < TABLE_REACH && s.ahead > 0.3);
      const near = spots.filter(({ i }) => (mine === null ? isFree(i) : i === mine)).sort((a, b) => a.s.far - b.s.far)[0] ?? spots[0];
      if (!near) return null;
      const { x, z, feet, y } = near.c;
      return { kind: "touch", label: mine === null ? "Взять камеру" : "Вернуть камеру", at: new THREE.Vector3(x, feet + y, z), run: mine === null ? take : giveBack };
    },
    /** камера в моей руке; hidden — руки заняты другим */
    carry(at: Spot, feet: number, yaw: number, hidden: boolean) {
      mineMesh.visible = view.hand && !view.finder && !hidden;
      return mineMesh.visible ? hold(mineMesh, "camera", at, feet, yaw) : null;
    },
    /** у кого из людей камера в руке */
    inHands(): ReadonlySet<number> {
      const all = new Set<number>();
      for (let i = 0; i < CAMERAS.length; i++) {
        const h = i === mine ? null : holder(i);
        if (h?.hand) all.add(h.id);
      }
      return all;
    },
    /** новости с сервера прогулки; fresh — всё заново после соединения */
    world(rows: readonly (readonly [key: number, value: number | null])[], fresh: boolean) {
      if (fresh) known.clear();
      for (const [key, v] of rows) if (CAMERAS[key - CAMERA_FLAG]) known.set(key - CAMERA_FLAG, v ?? 0);
    },
    step(now: number) {
      table.forEach((o, i) => (o.visible = isFree(i) && hall.shows(o.position) && hall.sees(o.position, 0.3)));
      if (mine === null || me() === null || known.get(mine) === mark()) {
        disputed = 0;
        return;
      }
      if (!holder(mine)) return tell(mine, mark()); // сервер перезапустился или мой номер сменился
      disputed ||= now;
      if (now - disputed < DISPUTE_MS) return;
      drop();
      note("Эту камеру уже взяли. Возьмите другую");
    },
    /** прогулка закончилась: камера снова на столе, записи остаются до закрытия приложения */
    reset() {
      giveBack();
      known.clear();
      mineMesh.visible = false;
      for (const o of table) o.visible = false;
    },
    dispose: () => void group.removeFromParent(),
  };
}
