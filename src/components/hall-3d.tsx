"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import Image from "next/image";
import { Car, Hand, MessageCircleHeart } from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { HALL, SEATS, TABLES } from "@/lib/hall-layout";
import { isNpcId, LOCALS, type Look, type Npc } from "@/lib/game/npc";
import { CHAINS, outdoors, type Part } from "@/lib/rooms";
import { bump, astray, atSwitches, atTithe, ceilingAt, chairAhead, clearance, deskChair, doorAhead, doorOpen, doorWaits, dropChair, escape, eyeRoom, floorAt, free, heldChair, holdChair, isOpen, knocks, leash, LIFT, move, openPart, partAt, pinChairs, pinned, placeNumber, pushing, resetWalk, setDoor, SIT_SECONDS, sitting, switchAhead, takeChair, turn, waitsAhead, WALK, WALK_START, type Chair, type Spot } from "@/lib/walk";
import { CORRIDOR, LAMPS, seatById, STAGE_FOCUS, toWorld, VENUE } from "@/lib/venue";
import { Snowfall } from "./app/winter";
import { createHallScene } from "./hall-scene";
import type { SeatVisual } from "./seat-map";
import { loadVenue, modelUrl, type Tiles } from "./venue-model";
import { joinHall, type Online } from "@/lib/online/client";
import { createOthers, shakePoints } from "./others";
import type { Janitor } from "./janitor";
import { createCamcorder, NO_CAMERA, type Camcorder, type CamView } from "./camcorder";
import { BagWindow, Finder } from "./game/bag";
import { PhotoMode, type Lens, type Snapshot } from "./photo-mode";
import { aimSelfie, snapshot } from "./snapshot";
import { createErrands, kmh, type Cast, type ErrandScene, type ErrandView, type Offer } from "./errand-scene";
import { createWatch, type Watch } from "./watch";
import { WatchScreen } from "./watch-screen";
import { createHeading, under } from "./gait";
import { createPace, keepDpr, startDpr } from "./pace";
import { isHd } from "./quality";
import { warmUp } from "./warm-up";
import { roomLights } from "./room-light";
import { createShared } from "./shared";
import { loadExtra, loadPart } from "./venue-rooms";
import { avatarOf } from "./npc-look";
import { loadGuests, type Avatar } from "./people";
import { TitheSheet } from "./tithe-sheet";
import { ChatFeed, ChatPanel, type ChatLine } from "./walk-chat";
import { DRIVER, PASSENGER, PHRASES, SALAM, VOICED } from "@/lib/online/protocol";
import { GATE } from "@/lib/car";
import type { Deed } from "@/lib/game/rules";
import { censor } from "../../server/online/censor.mjs";
import { ActionWheel, Ask, type ActionId } from "./walk-actions";
import { ANSWER_MS, dealMs, passMs, type Deal } from "@/lib/online/deal";
import { createCheer, dealPose, GIFT_GAP } from "./gift";
import { HUG_GAP, HUG_MS, HUG_SIDE, hugAt, SHAKE_GAP, SHAKE_MS, SHAKE_REACH, shakeAt } from "./hug";
import { engine, play, playVoice, readySounds } from "./sounds";
import { closeMic, talk } from "./voice";
import { useShop } from "./use-shop";
import { GEAR, giftBit, ITEMS, PROPOSE, type ItemId } from "@/lib/shop/items";
import { gearSample } from "./gear";
import { atBooth, thingAhead, thingsFor, type ThingId } from "@/lib/game/things";
import { PlayerWindow } from "./game/player-card";
import { nextStep, NO_GAME, type Game } from "./game/use-game";
import type { Present } from "./game/people-window";
import { Objective, RaceBar, usePlay } from "./game/use-play";
import { ErrandStrip } from "./game/errand-strip";
import { HINT_MS, stillInput, WalkPad, type ChairAct, type DoorAct, type LampState, type WalkInput } from "./walk-pad";
import type { Figure } from "@/lib/figure";
import { haptic } from "@/lib/telegram/webapp-client";

type Props = {
  /** Свободная от меню часть экрана: зал встаёт по её центру. Сам холст всегда во весь экран и не меняет размер. */
  frame?: RefObject<HTMLElement | null>;
  statuses: Record<string, SeatVisual>;
  /** кто сидит на занятых местах: парень или девушка */
  figures?: Record<string, Figure>;
  onSeatTap: (id: string) => void;
  /** место, к которому подвести камеру */
  focusSeatId?: string | null;
  /** показать вид на сцену с этого места */
  viewSeatId?: string | null;
  /** открыто меню входа: оно непрозрачное, а зал под ним готовится к прогулке */
  lobby?: boolean;
  /** зал и этот персонаж готовы: войти можно без ожидания */
  onPrepared?: (hero: Look) => void;
  /** прогулка по залу от первого лица */
  walking?: boolean;
  /** кем человек идёт по залу и видит ли он себя со спины */
  hero?: Look | null;
  /** ник, под которым человека видят другие */
  nick?: string;
  /** задания и опыт человека */
  game?: Game;
  /** растёт, когда человек начал собирать бубенцы */
  raceKey?: number;
  /** то же командой */
  rushKey?: number;
  /** поручение, которое человек взял в списке; key растёт с каждым нажатием */
  errand?: { id: Deed; key: number } | null;
  ownEyes?: boolean;
  /** сколько людей сейчас гуляет вместе со мной; null — человек один или связи нет */
  onCompany?: (people: Present[] | null) => void;
  /** увеличение числа возвращает исходный вид */
  resetKey: number;
  active: boolean;
  /** WebGL недоступен, потерян или устройство не справляется */
  onFail: (reason: "unavailable" | "slow") => void;
  /** не отключать 3D из-за низкой скорости: человек включил его сам */
  forced: boolean;
  /** показать вступление (церковь → зал), если человек его ещё не видел */
  intro?: boolean;
};

type Pose = { pos: THREE.Vector3; target: THREE.Vector3; fov: number };
/** Сколько метров от камеры до спины персонажа, пока человек не приблизил её сам */
const BOOM = 2.5;
/** …и на сколько она сдвинута вправо на каждый метр: фигура не закрывает сцену */
const SHOULDER = 0.15;
/** На сколько голова сидящего впереди туловища, м */
const LEAN = 0.27;
/** Как быстро поворот головы догоняет палец: за кадр в 1/60 с — около половины пути */
const SPIN = 40;
/** Ближе этого можно предложить обняться, м */
const HUG_REACH = 2;
/** До человека на таком расстоянии достаёт нажатие, м */
const MEET_M = 9;
/** Дольше держать меню входа нельзя: не готово — войдём так */
const READY_MS = 12_000;
/** С какого расстояния палец достаёт до выключателя, м */
const ARM = 0.48;
/** С какого расстояния створку можно открыть нажатием на неё, м */
const DOOR_TAP = 2.4;

type Api = { /** голос по рации */ voice: (mime: string, data: string) => void; focusTable: (n: number, seatId?: string) => void; stageView: (id: string) => void; cover: () => void; ready: (h: Look) => Promise<void>; walk: () => void; join: (h: Look) => void; wear: (mask: number) => void; renew: () => void; /** взять поручение; null — отложить */ errand: (id: Deed | null) => void; /** общая вещь на сервере прогулки; false — связи нет или в зале больше никого */ flag: (key: number, value: number) => boolean; leaveStageView: () => void; reset: () => void; invalidate: () => void; /** снять то, что видно; null — не вышло */ snap: () => Promise<Snapshot | null>; /** встать спиной к фотозоне */ pose: () => void; cam: Camcorder; hall: ReturnType<typeof createHallScene> };

const TAP_PX = 8;
/** Стена зала с дверью в коридор */
const VENUE_BACK = HALL.height / 200;
/** Дальше этого расстояния стулья мелкие: нажатие сначала приближает стол */
const PICK_DISTANCE = 11;
/** Дольше ждать модель зала нельзя: человек пришёл выбрать место. В запасном зале нет двери в коридор, поэтому не торопимся */
const MODEL_TIMEOUT = 20_000;
const INTRO_KEY = "venueIntro2";
/** Сколько самое меньшее видна церковь и сколько длится пролёт в зал */
const CHURCH_MS = 2600;
const FLIGHT_MS = 3000;
/** Кадр не может продвинуть анимацию дальше: подвисание замедляет её, но не проматывает */
const MAX_STEP = 50;

/** Рождественская звезда на небе (venue-yard.ts): куда смотреть, чтобы её увидеть */
const STAR = new THREE.Vector3(0.42, 0.52, 0.74).normalize();
const JOB_ICONS = { touch: Hand, talk: MessageCircleHeart, drive: Car } as const;

const introSeen = () => {
  try {
    return !!localStorage.getItem(INTRO_KEY);
  } catch {
    return true;
  }
};

export default function Hall3D({ frame: area, statuses, figures, onSeatTap, focusSeatId, viewSeatId, lobby = false, onPrepared, walking = false, hero = null, nick, game = NO_GAME, raceKey = 0, rushKey = 0, errand = null, ownEyes = false, onCompany, resetKey, active, onFail, forced, intro: withIntro = false }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const [phase, setPhase] = useState<"loading" | "intro" | "ready">("loading");
  // Первый заход: вместо ожидания человек видит церковь, потом камера влетает в зал
  const [church] = useState(() => withIntro && !introSeen() && !matchMedia("(prefers-reduced-motion: reduce)").matches);
  const skip = useRef<() => void>(() => {});
  const walkInput = useRef(stillInput());
  const [lights, setLights] = useState<LampState>(null);
  const [praying, setPraying] = useState(false);
  const [kneeling, setKneeling] = useState(false);
  /** кто предлагает обняться */
  const [ask, setAsk] = useState<{ from: number; name: string; /** 0 — обняться, иначе что дарят */ item: number } | null>(null);
  /** короткое сообщение человеку: гаснет само */
  const [toast, setToast] = useState<string | null>(null);
  /** идёт объятие, рукопожатие или подарок: лишние кнопки и прицел убраны */
  const [meeting, setMeeting] = useState(false);
  const [chairAct, setChairAct] = useState<ChairAct>(null);
  /** сидит за компьютером; какая камера открыта во весь экран */
  const [desk, setDesk] = useState(false);
  const [watching, setWatching] = useState<number | null>(null);
  const watchRef = useRef<number | null>(null);
  const [doorAct, setDoorAct] = useState<DoorAct>(null);
  const [together, setTogether] = useState(false);
  /** чат: сообщения этой прогулки, открыт ли он и можно ли печатать своё */
  const [lines, setLines] = useState<ChatLine[]>([]);
  /** что умеет сервер прогулки; 0 — связи нет */
  const [server, setServer] = useState(0);
  const [atBox, setAtBox] = useState(false);
  const [opened, setOpened] = useState<"chat" | "tithe" | "actions" | "bag" | "photo" | null>(null);
  /** человек фотографирует: себя или то, на что смотрит */
  const [lens, setLens] = useState<Lens>("self");
  const lensRef = useRef<Lens | null>(null);
  /** вещь, до которой можно дотянуться, и игрок, чью карточку открыли */
  const [thing, setThing] = useState<ThingId | null>(null);
  const [met, setMet] = useState<string | null>(null);
  /** поручение, которое сейчас выполняют, что можно сделать рядом и за рулём ли человек */
  const [task, setTask] = useState<ErrandView | null>(null);
  const [job, setJob] = useState<{ kind: Offer["kind"]; label: string } | null>(null);
  const [driving, setDriving] = useState(false);
  const [riding, setRiding] = useState(false);
  /** вид из салона; выбор остаётся до следующей поездки */
  const [cabin, setCabin] = useState(false);
  const cabinRef = useRef(false);
  useEffect(() => {
    cabinRef.current = cabin;
    api.current?.invalidate();
  }, [cabin]);
  const speed = useRef<HTMLSpanElement>(null);
  const score = useRef<HTMLSpanElement>(null);
  const drift = useRef({ score: 0, left: 0 });
  const [talking, setTalking] = useState(false);
  /** пока микрофон открывается, палец могли уже убрать */
  const mic = useRef<{ held: boolean; stop: (() => void) | null }>({ held: false, stop: null });
  /** камера студии Эдика: в инвентаре ли она, смотрит ли человек в неё и что снято */
  const [cam, setCam] = useState<CamView>(NO_CAMERA);
  const compass = useRef<HTMLSpanElement>(null);
  const [draw] = useState(() => () => api.current?.invalidate());
  const [things] = useState(() => () => api.current?.hall.things);
  const quest = usePlay({ onPhoto: () => { api.current?.pose(); photo("self"); }, clips: cam.clips, game, hall: things, draw, note: setToast, flag: (key, value) => api.current?.flag(key, value) ?? false });
  const shop = useShop(walking, () => api.current?.renew(), setToast);
  const wearRef = useRef(0);
  useEffect(() => {
    wearRef.current = shop.wear;
    api.current?.wear(shop.wear);
  }, [shop.wear]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!ask) return;
    const t = setTimeout(() => setAsk(null), ask.item ? ANSWER_MS : 12_000);
    return () => clearTimeout(t);
  }, [ask]);
  const lineId = useRef(0);
  const hear = (name: string, text: string, mine = false) => setLines((all) => [...all.slice(-49), { id: ++lineId.current, name, text, mine }]);
  const now = { game, onSeatTap, onFail, forced, active, withIntro, ownEyes, statuses, onCompany, hear, tithe: () => setOpened("tithe"), quest, meet: setMet, gave: shop.change, claim: shop.claim };
  const cb = useRef(now);
  useEffect(() => {
    cb.current = now;
  });

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      // при плотности экрана от 2 сглаживание почти не видно, а видеокарте оно стоит заметно: на таких телефонах выключаем
      renderer = new THREE.WebGLRenderer({ antialias: (window.devicePixelRatio || 1) < 2, powerPreference: "high-performance" });
    } catch {
      cb.current.onFail("unavailable");
      return;
    }
    const hall = createHallScene();
    const canvas = renderer.domElement;
    canvas.className = "block h-full w-full touch-none";
    el.appendChild(canvas);
    // проверка шейдеров ждёт видеокарту посреди кадра; ошибки в них ловим при разработке
    renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
    renderer.localClippingEnabled = true;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // тень есть только у персонажа: пересчитываем её, только когда он в зале
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    /** Чёткость одна и та же в покое и в движении: иначе картинка «мылится» при каждом шаге */
    // больше 2 глаз на телефоне не различает, а пикселей при 3 вдвое больше: начинаем с 2
    // в HD чёткость не опускаем ниже двух точек на точку экрана
    const sharp = Math.min(window.devicePixelRatio || 1, 2);
    const pace = isHd() ? createPace(sharp, sharp) : createPace(startDpr(sharp));
    let dpr = pace.dpr;
    keepDpr(dpr); // шаг вверх запоминается сразу: если всё плавно, за несколько входов чёткость вернётся к полной

    const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 420);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.screenSpacePanning = false;
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

    /** Окно для зала внутри холста, px: сверху и по высоте. Меню открылось — окно плавно подвинулось */
    const size = { w: 0, h: 0 };
    const win = { top: 0, h: 0 };
    const goal = { top: 0, h: 0 };
    /** поверх зала непрозрачное меню: кадры на экран не нужны */
    let covered = false;
    /** откуда человек ушёл в прогулку или на своё место; пока это задано, зал во весь экран, без меню */
    let before: Pose | null = null;

    /** Обзор: подбираем расстояние, чтобы зал поместился по ширине узкого экрана */
    const overview = (): Pose => {
      // на высоком экране смотрим круче сверху, чтобы зал занимал больше места
      const dir = new THREE.Vector3(0, THREE.MathUtils.clamp((2.2 * goal.h) / (size.w || 1), 1.15, 2.7), 0.95).normalize();
      const target = new THREE.Vector3(0, 0, 0.35);
      const probe = new THREE.PerspectiveCamera(34, size.w / goal.h || 1, 0.1, 200);
      const corner = new THREE.Vector3();
      const fits = (dist: number) => {
        probe.position.copy(target).addScaledVector(dir, dist);
        probe.lookAt(target);
        probe.updateMatrixWorld();
        for (const x of [-HALL.width / 200, HALL.width / 200])
          for (const [y, z] of [[0, HALL.height / 200], [VENUE.wallHeight, -HALL.height / 200], [VENUE.wallHeight * 0.6, HALL.height / 200]]) {
            corner.set(x, y, z).project(probe);
            if (Math.abs(corner.x) > 0.97 || Math.abs(corner.y) > 0.95) return false;
          }
        return true;
      };
      let [near, far] = [10, 70];
      for (let i = 0; i < 12; i++) {
        const mid = (near + far) / 2;
        if (fits(mid)) far = mid;
        else near = mid;
      }
      return { pos: target.clone().addScaledVector(dir, far), target, fov: 34 };
    };

    let seated: string | null = null;
    const applyLimits = () => {
      const s = !!seated;
      controls.minDistance = s ? 0 : 3.2;
      controls.maxDistance = s ? Infinity : 70;
      controls.minPolarAngle = s ? Math.PI * 0.3 : 0.12;
      controls.maxPolarAngle = s ? Math.PI * 0.7 : 1.38;
      controls.enableZoom = controls.enablePan = !s;
      controls.rotateSpeed = s ? 0.35 : 0.75; // сидя палец вправо — смотрим вправо, как на прогулке
    };

    const ray = new THREE.Raycaster();
    // --- отрисовка по требованию ---
    let frame = 0;
    let tween: { from: Pose; to: Pose; at: number; ms: number; done?: () => void } | null = null;
    let last = 0;
    /** сколько уже длится пролёт вступления по часам */
    let spent = 0;
    /** оживление зала, когда человек сидит внутри и ничего не трогает */
    let liveTimer: ReturnType<typeof setTimeout> | undefined;
    let lively = 0;
    let lagging = 0;
    const render = (now: number) => {
      frame = 0;
      let more = false;
      const step = last ? Math.min(MAX_STEP, now - last) : 0;
      // очень медленное устройство: пролёт не держит экран дольше двух своих длин. Одно подвисание — не больше секунды
      if (intro && tween && last) spent += Math.min(1000, now - last);
      if (spent > FLIGHT_MS * 2) endIntro();
      if (tween) {
        tween.at += step;
        const k = Math.min(1, tween.at / tween.ms);
        const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
        camera.position.lerpVectors(tween.from.pos, tween.to.pos, e);
        controls.target.lerpVectors(tween.from.target, tween.to.target, e);
        camera.fov = THREE.MathUtils.lerp(tween.from.fov, tween.to.fov, e);
        camera.updateProjectionMatrix();
        camera.lookAt(controls.target);
        more = k < 1;
        if (!more) {
          const { done } = tween;
          tween = null;
          controls.enabled = true;
          done?.();
        }
      } else if (walker) {
        more = stepWalk(step / 1000);
      } else {
        more = controls.update();
        if (!seated) {
          controls.target.x = THREE.MathUtils.clamp(controls.target.x, -8, 8);
          controls.target.z = THREE.MathUtils.clamp(controls.target.z, -7, 7);
          controls.target.y = 0;
        }
      }
      const inside = !!walker || camera.position.y < VENUE.wallHeight - 0.05; // на чердаке и лестнице человек выше потолка зала
      hall.setInside(inside);
      const alive = hall.tick(reduced ? 0 : (now / 1000) % 3600) && inside && !reduced;
      if (glide(step)) more = true;
      if (hall.stepRooms(reduced ? 1e6 : step, walker ? errands.road() : undefined)) more = true;
      if (knocks.length) hear();
      const here = walker && { x: walker.at.x, y: walker.feet + 1, z: walker.at.z };
      if (walker && watchRef.current === null && watch?.monitor(renderer, camera.position, now) && !reduced) tickLater();
      const selfie = walker && lensRef.current === "self" ? face : null;
      if (selfie) aimSelfie(selfie, { ...walker!.at, feet: walker!.feet }, walker!.yaw, walker!.pitch, !!walker!.chair, size.w / size.h);
      const shot = selfie ?? (walker && watch && watchRef.current !== null ? watch.camera(watchRef.current, camera.aspect, reduced ? 0 : now) : null);
      const view = shot ?? camera;
      if (shot) hall.follow(shot, shot.getWorldDirection(aside).add(shot.position), selfie ? here : undefined);
      else hall.follow(camera, controls.target, here);
      if (walker && !shot && hall.shine(renderer, aside.copy(camera.position), step || 16)) more = true;
      if (walker && shared.step(online, now, reduced ? 1e6 : step || 16)) more = true;
      if (walker) {
        cam.step(now);
        others.filming = cam.inHands();
      }
      if (online && others.step(online, now, view, walker && { ...walker.at, feet: walker.feet, free: !walker.chair && !walker.air && !walker.hug })) more = true;
      if (walker) {
        errands.follow(others.drivers, others.riders);
        if (errands.step(errandsAt ? (now - errandsAt) / 1000 : 0, now, { ...walker.at, yaw: walker.yaw, feet: walker.feet }, view, !reduced, casting(now))) {
          if (reduced) tickLater(250);
          else more = true;
        }
        errandsAt = now;
        point();
      }
      if (walker && locals.length) {
        if (stepLocals(now, view) && !reduced) more = true;
        if (!more) tickLater(reduced ? 1000 : 250);
        leadOn();
      }
      if (walker) renderer.shadowMap.needsUpdate = true;
      if (hall.switches.fade(reduced ? Infinity : step)) more = true;
      if (hall.tithe.step(step)) more = true;
      if (walker && hall.things.step(reduced ? 0 : now, step)) more = true;
      if (cheer.step(now)) more = true;
      // на ходу — через два кадра на третий, чтобы загрузка не сливалась в сплошной рывок
      jobbed = !!firsts.length && ++rested > (walker && walker.pace > 0.02 ? 2 : 0);
      if (jobbed) {
        rested = 0;
        firsts.shift()!();
      }
      renderer.render(hall.scene, view);
      if (snapping) {
        const done = snapping;
        snapping = null;
        const look = view.getWorldDirection(aside);
        const booth = !!walker && atBooth(walker.at, { x: look.x, z: look.z });
        void snapshot(renderer, hall.scene, view, size.w > size.h).then((image) => done(image && { image, booth }), () => done(null));
        play("shutter");
      }
      if (walker && !shot && cam.shoot(canvas, now, camera.position, heading)) more = true;
      if (more || (shot && !reduced)) {
        if (last && !burdened) measure(now - last); // кадр с загрузкой не говорит о скорости телефона
        burdened = jobbed;
        last = now;
        invalidate();
      } else {
        last = 0;
        if (alive && lagging < 6) {
          // снег и огоньки идут спокойно, 20 кадров в секунду; если телефону и это тяжело — замирают
          lagging = lively && now - lively > 180 && now - lively < 1500 ? lagging + 1 : 0;
          lively = now;
          clearTimeout(liveTimer);
          liveTimer = setTimeout(invalidate, 45);
        } else lively = 0;
      }
    };
    /** прогулка: где человек стоит, куда смотрит и на какой высоте глаза */
    let watch: Watch | null = null;
    /** камера, которой человек снимает себя, и снимок, которого ждут */
    const face = new THREE.PerspectiveCamera(58, 1, 0.05, 120);
    let snapping: ((s: Snapshot | null) => void) | null = null;
    const aside = new THREE.Vector3();
    /** дядя Коля и брат Анатолий; пока их не видно, кадры не рисуются подряд — они идут дальше по редким */
    const locals: Janitor[] = [];
    let localsAt = 0;
    let errandsAt = 0;
    let localsAsked = false;
    let rare: ReturnType<typeof setTimeout> | undefined;
    /** кого играет человек с этим телефоном */
    let role: Npc | null = null;
    /** персонажи, за которых сейчас играют люди: своя фигура персонажа на это время пропадает */
    const casting = (now: number): Cast => {
      const at: Cast["at"] = new Map(
        [...(online?.others.values() ?? [])].flatMap(({ npc, track }) => {
          const pose = npc && track.at(now)?.pose;
          return pose ? [[npc, { x: pose.x, z: pose.z, feet: pose.feet, yaw: pose.yaw }] as const] : [];
        }),
      );
      return { at: role && walker ? new Map([...at, [role, { ...walker.at, feet: walker.feet, yaw: walker.yaw }]]) : at, self: role };
    };
    const stepLocals = (now: number, view: THREE.PerspectiveCamera): boolean => {
      const since = localsAt ? (now - localsAt) / 1000 : 0;
      localsAt = now;
      const { at, feet, yaw } = walker!;
      const company = online ? others.people() : [];
      const cast = casting(now).at;
      LOCALS.forEach((id, i) => locals[i]?.replace(cast.get(id) ?? null));
      let seen = false;
      for (const who of locals) if (who.step(since, reduced ? 0 : now / 1000, { ...at, feet, yaw }, view, company)) seen = true;
      return seen;
    };
    /** Дядю Колю ведёт этот телефон, и другие ждут его шагов. Пока здесь его не видно, он идёт без картинки: кадры ради него не рисуются */
    let leading: ReturnType<typeof setTimeout> | undefined;
    const leadOn = () => {
      clearTimeout(leading);
      if (!online?.me || online.host !== online.me || !online.others.size) return;
      leading = setTimeout(() => {
        if (disposed || !walker || !cb.current.active) return;
        const now = performance.now();
        const ms = now - localsAt;
        if (stepLocals(now, camera) || shared.step(online, now, ms)) invalidate();
        leadOn();
      }, 95);
    };
    const tickLater = (ms = 250) => {
      clearTimeout(rare);
      rare = setTimeout(invalidate, ms);
    };
    const summon = () => callLocals().catch(() => void (localsAsked = locals.length > 0));
    const callLocals = async () => {
      if (localsAsked) return;
      localsAsked = true;
      const { createJanitor } = await import("./janitor");
      for (const id of LOCALS) {
        const who = await createJanitor(hall, prepare, id);
        if (disposed) return who.dispose();
        locals.push(who);
        invalidate();
      }
    };
    let atDesk = false;
    const offerDesk = (yes: boolean) => {
      if (yes === atDesk) return;
      setDesk((atDesk = yes));
      if (!yes) setWatching((watchRef.current = null));
    };
    let tiles: Tiles | null = null;
    let door: Promise<void> | null = null;
    let mapped: Promise<unknown> | null = null;
    /** карта для камеры: пока её нет, камеру держат только стены и колонны */
    const loadSolid = () =>
      insist(async () => {
        const res = await fetch(modelUrl("solid.bin"));
        if (!res.ok) throw new Error("solid");
        const [{ readSolid, setSolid, unpack }, file] = await Promise.all([import("@/lib/solid"), res.arrayBuffer()]);
        if (disposed) return;
        const { head, body } = readSolid(new Uint8Array(file));
        const cells = await unpack(body);
        if (disposed) return;
        setSolid(head, cells);
        invalidate();
      });
    /** коридор нужен только на прогулке: пока его модель не пришла, дверь зала закрыта */
    const openDoor = (): Promise<void> => {
      if (door || !tiles) return door ?? Promise.resolve();
      const has = tiles;
      if (!mapped) mapped = loadSolid();
      return (door = import("./venue-corridor").then((m) => m.loadCorridor(has)).then(
        async (c) => {
          if (c) await prepare(c.root, true);
          if (disposed || !c) return;
          hall.useCorridor(c);
          unlock("corridor");
          invalidate();
          void loadRooms(has); // меню ждёт только коридор, остальная церковь догоняет
        },
        async () => {
          // сеть подвела: без коридора из зала не выйти, поэтому пробуем снова сами
          await new Promise((r) => setTimeout(r, 3000));
          door = null;
          if (!disposed && (before || covered)) void openDoor();
        },
      ));
    };
    /** помещения, чьи модели уже на месте; в них можно войти, пока идёт прогулка */
    const ready: Part[] = [];
    const unlock = (part: Part) => {
      ready.push(part);
      if (before) openPart(part);
    };
    /** сеть моргнула — пробуем ещё, пока не получится: иначе комната осталась бы закрытой до конца прогулки */
    const insist = async <T,>(get: () => Promise<T>): Promise<T | null> => {
      for (let pause = 2000; !disposed; pause = Math.min(pause * 2, 20_000)) {
        try {
          return await get();
        } catch {
          await new Promise((r) => setTimeout(r, pause));
        }
      }
      return null;
    };
    /** остальная церковь приходит по очереди, между частями телефон успевает рисовать прогулку */
    const loadRooms = async (has: Tiles) => {
      const extra = await insist(loadExtra);
      if (disposed || !extra) return;
      const dressing = hall.useExtra(extra);
      if (dressing) {
        await prepare(dressing.sample, true);
        if (disposed) return;
        dressing.put();
        invalidate();
      }
      for (const chain of CHAINS)
        for (const part of chain) {
          const m = await insist(() => loadPart(part, has));
          if (disposed) return;
          if (!m) break;
          await prepare(m.root, part !== "yard" && part !== "back" && part !== "garden"); // улица в полах не отражается
          if (disposed) return;
          hall.usePart(m);
          if (part === "yard") errands.useCars(m.cars);
          unlock(part);
          invalidate();
          await new Promise((r) => setTimeout(r, covered ? 0 : 250));
        }
    };
    let walker: {
      at: Spot; yaw: number; pitch: number; pace: number; way: number; body: number; boom: number;
      /** сколько пути пальца ещё не превращено в поворот головы, px */
      spin: { x: number; y: number };
      /** ступни над полом зала, скорость вверх; air — в прыжке или падает; dip — присел, приземляясь */
      feet: number; up: number; air: boolean; dip: number;
      /** насколько пригнулся, выбранное отдаление камеры за спиной, обычный угол обзора */
      low: number; zoom: number; fov: number;
      /** молитва: k — насколько сложены руки; was — куда человек смотрел, free — сам крутит головой; knees — на коленях, kneel — насколько уже опустился */
      pray: { on: boolean; k: number; free: boolean; was: number; knees: boolean; kneel: number };
      /** объятие или рукопожатие: с кем, куда встать и куда смотреть, когда началось */
      hug: { with: number | Janitor; /** жмут руку, а не обнимаются */ shake: boolean; /** дарят вещь или делают предложение */ deal?: { of: Deal; role: "give" | "take"; passed: boolean }; clapped: boolean; x: number; z: number; yaw: number; at: number } | null;
      /** выключатель или ящик: k — насколько вытянута рука, done — уже дотронулся, spent — сколько человек тянется, с */
      press: { act: () => void; k: number; spent: number; done: boolean; at: THREE.Vector3; /** подходить не нужно: рука только показывает */ stay: boolean } | null;
      /** рядом хлопнула дверь: насколько ещё вздрагивает камера, 0…1 */
      quake: number;
      /** открытая на человека дверь отодвигает его сюда */
      slip: Spot | null;
      /** стул: k — насколько человек уже сел */
      chair: { seat: Chair; k: number; leaving: boolean; last: Spot; free: boolean } | null;
    } | null = null;
    /** Материалы нового предмета готовятся заранее, пока его ещё не видно: появление не подвешивает кадр */
    /** Рисование впрок: на открытом холсте только перед настоящим кадром, иначе мигнёт; под меню холста не видно */
    const firsts: (() => void)[] = [];
    /** сколько кадров прошло без такого рисования; было ли оно в этом кадре и в прошлом */
    let rested = 0;
    let jobbed = false;
    let burdened = false;
    const beforeFrame = (job: () => void) =>
      new Promise<void>((done) => {
        const skip = setTimeout(() => {
          if (firsts.includes(run)) firsts.splice(firsts.indexOf(run), 1);
          done();
        }, 1000);
        const run = () => {
          clearTimeout(skip);
          if (!disposed) job();
          done();
        };
        const queue = () => {
          firsts.push(run);
          invalidate();
        };
        if (covered) requestAnimationFrame(() => (covered ? run() : queue()));
        else queue();
      });
    const prepare = (o: THREE.Object3D, mirrored = false) => warmUp(renderer, o, camera, hall.scene, beforeFrame, mirrored).catch(() => {});
    /** общая прогулка: связь с сервером и другие люди в зале */
    let online: Online | null = null;
    const others = createOthers(hall, prepare, () => invalidate(), (id) => startMeet(id, true));
    const cheer = createCheer(hall.scene);
    /** поручения: вещи, прохожие, стол регистрации и машины */
    const errands: ErrandScene = createErrands({
      hall,
      prepare,
      local: (id) => locals[LOCALS.indexOf(id)],
      note: setToast,
      done: () => cb.current.game.done,
      points: () => cb.current.game.points,
      finish: (what) => cb.current.quest.did(what),
      onView: setTask,
      open: (what, done) => cb.current.quest.studio(what, done),
      camera: () => cam.view().have,
      invalidate: () => invalidate(),
    });
    const cam = createCamcorder({
      hall,
      note: setToast,
      onView: setCam,
      film: (eye, look, dt) => errands.film(eye, look, dt),
      send: (key, value) => void (online?.shared && online.flag(key, value)),
      me: () => (online?.shared ? online.me : null),
      others: () => online?.others.keys() ?? [],
    });
    let jobKey = "";
    const offerJob = (next: Offer | null) => {
      const key = next ? next.kind + next.label : "";
      if (key !== jobKey) setJob((jobKey = key) && next ? { kind: next.kind, label: next.label } : null);
    };
    /** стрелка и метры до цели пишутся прямо в страницу: React ради них не пересчитывается */
    const point = () => {
      const el = compass.current;
      const to = el && walker && errands.pointer({ ...walker.at, yaw: walker.yaw, feet: walker.feet });
      if (!el) return;
      el.style.visibility = to ? "" : "hidden";
      if (!to) return;
      el.style.setProperty("--turn", `${-to.turn}rad`);
      el.dataset.level = String(to.level);
      const far = `${to.level > 0 ? "выше, " : to.level < 0 ? "ниже, " : ""}${Math.max(1, Math.round(to.far))} м`;
      if (el.lastChild!.textContent !== far) el.lastChild!.textContent = far;
    };
    /** в каких частях церкви человек уже был */
    const seenParts = new Set<Part>();
    /** Прогулка сама замечает, что человек попробовал */
    const notice = (w: NonNullable<typeof walker>) => {
      const { tried } = cb.current.quest;
      const part = partAt(w.at, w.feet);
      if (part && !seenParts.has(part)) {
        seenParts.add(part);
        if ((["ground", "annex", "cellar", "classes", "yard"] as const).every((x) => seenParts.has(x))) tried("tour");
      }
      if (w.chair?.k === 1 && w.chair.seat.id.startsWith("seat:") && part && outdoors(part)) tried("bench");
      if (w.pray.kneel === 1) tried("knees");
      if (part === "yard" && w.at.z < -16 && heading.dot(STAR) > 0.93) tried("sky");
    };
    /** одна церковь на всех: двери, стулья, свет, слайды, дядя Коля */
    const shared = createShared({
      things: hall.things,
      others,
      locals,
      onDoor: (at, key) => {
        const w = walker;
        if (!w) return;
        play("creak", Math.hypot(at.x - w.at.x, at.z - w.at.z, (at.y - w.feet - 1) * 2));
        const to = w.chair || w.air ? w.at : escape(w.at, w.feet, key);
        if (to !== w.at) w.slip = to;
      },
      onMoved: () => {
        const w = walker;
        if (w && !w.chair && !w.air && !free(w.at, w.feet)) w.slip = escape(w.at, w.feet);
      },
      onTaken: () => setToast("Этот стул уже взяли"),
      onRush: (key, value, who) => cb.current.quest.rush(key, value, who === online?.me),
      onCameras: (rows, fresh) => cam.world(rows, fresh),
    });
    let waved = -Infinity;
    /** когда последний раз смотрели, кто рядом занят тем же */
    let togetherAt = 0;
    let together = false;
    /** мне дарят или делают предложение: повернуться к этому человеку, если сам не занят */
    let called: { to: number; since: number } | null = null;
    /** про какой стул уже сказали, что его не выносят */
    let toasted: unknown = null;
    const vacant = (id: string) => !["taken", "reserved"].includes(cb.current.statuses[id]) && !others.sitsOn(id);
    /** какую кнопку показать у стула; React узнаёт только об изменениях */
    let offered: ChairAct = null;
    const offer = (next: ChairAct) => {
      if (next !== offered) setChairAct((offered = next));
    };
    let prays = false;
    const showPraying = (on: boolean) => {
      if (on !== prays) setPraying((prays = on));
    };
    const placeOf = (who: number | Janitor) => (typeof who === "number" ? others.where(who) : who.where());
    /** Оба сходятся лицом друг к другу: обнимаясь — вплотную и чуть влево от себя, для рукопожатия — на длину рук */
    const startMeet = (other: number | Janitor, shake: boolean) => {
      const w = walker;
      const them = placeOf(other);
      if (!w || !them || w.chair) return;
      const [dx, dz] = [w.at.x - them.x, w.at.z - them.z];
      const far = Math.hypot(dx, dz) || 1;
      if (far > (shake ? SHAKE_REACH : HUG_REACH) + 1) return shake ? undefined : setToast("Вы уже далеко друг от друга");
      const [ux, uz] = [dx / far, dz / far];
      const yaw = Math.atan2(ux, uz);
      const [gap, side] = shake ? [SHAKE_GAP, 0] : [HUG_GAP, HUG_SIDE];
      // к дяде Коле подходит человек, а с другим человеком шагают навстречу оба
      const [cx, cz, half] = typeof other === "number" ? [(w.at.x + them.x) / 2, (w.at.z + them.z) / 2, gap / 2] : [them.x, them.z, gap];
      cb.current.quest.tried(typeof other === "number" ? "meet" : other === locals[1] ? "salamj" : null);
      if (typeof other === "number" && shake && online?.others.get(other)?.npc === "j") cb.current.quest.tried("salamj");
      w.hug = { with: other, shake, clapped: false, yaw, x: cx + ux * half - Math.cos(yaw) * side, z: cz + uz * half + Math.sin(yaw) * side, at: performance.now() };
      w.pray.on = false;
      invalidate();
    };
    /** «Салам»: с тем, кто ближе всех, жмут руку; рядом никого — машут */
    const greet = () => {
      const w = walker;
      if (!w || w.chair || w.air || w.hug || heldChair()) return false;
      const near = others.nearest(w.at.x, w.at.z, w.feet, SHAKE_REACH);
      const spot = near === null ? null : others.where(near);
      const who: number | Janitor | null = localNear(w, spot ? Math.hypot(spot.x - w.at.x, spot.z - w.at.z) : SHAKE_REACH)?.who ?? near;
      if (who === null || (typeof who !== "number" && !who.salam())) return false;
      if (typeof who === "number") others.shake(who, performance.now());
      startMeet(who, true);
      return true;
    };
    /** Двое встают лицом друг к другу: дарящий подходит, второй ждёт на месте */
    const startDeal = (other: number | Janitor, of: Deal, role: "give" | "take") => {
      const w = walker;
      const them = placeOf(other);
      if (!w || !them || w.chair) return;
      const [dx, dz] = [w.at.x - them.x, w.at.z - them.z];
      const far = Math.hypot(dx, dz) || 1;
      const spot = role === "give" ? { x: them.x + (dx / far) * GIFT_GAP, z: them.z + (dz / far) * GIFT_GAP } : { x: w.at.x, z: w.at.z };
      w.hug = { with: other, shake: false, clapped: false, yaw: Math.atan2(dx, dz), ...spot, at: performance.now(), deal: { of, role, passed: false } };
      w.pray.on = false;
      invalidate();
    };
    /** подарить тому, кто ближе: человеку на прогулке — с его согласия, жителю церкви — сразу */
    const giveTo = (item: number) => {
      const w = walker!;
      if (w.chair) return setToast("Встаньте, чтобы подарить");
      if (w.air || w.hug || heldChair()) return;
      const take = () => void (item !== PROPOSE && cb.current.gave(item, true)); // достал то, что дарит
      const [person, local] = [others.nearest(w.at.x, w.at.z, w.feet, HUG_REACH), localNear(w, HUG_REACH)];
      const spot = person === null ? null : others.where(person);
      if (person !== null && (!local || Math.hypot(spot!.x - w.at.x, spot!.z - w.at.z) <= local.d)) {
        if (serverVersion < 5) return setToast("Подарки другим заработают после обновления сервера прогулки");
        take();
        online?.offer(person, item);
      } else if (!local) setToast("Подойдите ближе к человеку");
      else {
        const now = performance.now();
        const deal: Deal = { item, state: "ask", asked: now, at: now };
        if (local.who.offered(deal)) {
          take();
          startDeal(local.who, deal, "give");
        } else setToast("Сейчас руки заняты. Подождите немного");
      }
    };
    /** что ответили; на общей прогулке — от сервера, у жителей церкви — сразу */
    const onDeal = (from: number, to: number, of: Deal) => {
      const me = online?.me;
      const mine = from === me || to === me;
      const [pal, role] = from === me ? [to, "give" as const] : [from, "take" as const];
      if (of.state === "yes" && of.item === PROPOSE && !mine) celebrate(others.where(from), others.where(to));
      if (!mine) return;
      if (of.state === "ask") {
        if (role === "give") return startDeal(pal, of, role);
        setAsk({ from, name: online?.others.get(from)?.name || "Гость", item: of.item });
        called = { to: from, since: performance.now() };
        return;
      }
      if (role === "take") setAsk(null);
      const g = walker?.hug;
      if (g?.deal && g.with === pal) g.deal.of = of;
      else if (of.state === "yes") startDeal(pal, of, role);
      answered(of, role);
    };
    const answered = (of: Deal, role: "give" | "take") => {
      if (of.state === "no") return role === "give" ? setToast(of.item === PROPOSE ? "Вам ответили «нет»" : "Подарок не взяли") : undefined;
      haptic("success");
      if (of.item !== PROPOSE) return;
      play("bells");
      setToast(role === "give" ? "Вам сказали «да»!" : "Вы сказали «да»!");
      const g = walker?.hug;
      if (g && walker) celebrate(placeOf(g.with), { ...walker.at, feet: walker.feet });
    };
    const celebrate = (a: { x: number; z: number; feet: number } | null, b: { x: number; z: number; feet: number } | null) => {
      if (a && b && !reduced) cheer.at((a.x + b.x) / 2, a.feet + 0.2, (a.z + b.z) / 2, performance.now() + 500);
    };
    const localNear = (w: { at: Spot; feet: number }, reach: number) => {
      let best: { who: Janitor; d: number } | null = null;
      for (const who of locals) {
        const p = who.where();
        const d = p && Math.abs(p.feet - w.feet) < 0.5 ? Math.hypot(p.x - w.at.x, p.z - w.at.z) : Infinity;
        if (d < (best?.d ?? reach)) best = { who, d };
      }
      return best;
    };
    const meet = (who: number, kind: "ask" | "hug", target: number) => {
      const me = online?.me;
      if (kind === "ask") {
        if (target === me) setAsk({ from: who, name: online?.others.get(who)?.name || "Гость", item: 0 });
      } else if (who === me || target === me) {
        setAsk(null);
        startMeet(who === me ? target : who, false);
      }
    };
    let knelt = false;
    const showKneeling = (on: boolean) => {
      if (on !== knelt) setKneeling((knelt = on));
    };
    /** то же для выключателей: горящие ряды, пока человек рядом */
    let lightsKey = "null";
    const offerLights = (now: LampState) => {
      const key = JSON.stringify(now);
      if (key === lightsKey) return;
      lightsKey = key;
      setLights(now);
    };
    let waitNote = 0;
    let doorShown: DoorAct = null;
    const offerDoor = (next: DoorAct) => {
      if (next !== doorShown) setDoorAct((doorShown = next));
    };
    let boxNear = false;
    const offerTithe = (near: boolean) => {
      if (near !== boxNear) setAtBox((boxNear = near));
    };
    /** Рука тянется к вещи и трогает её. Не дождавшись, следующее касание завершает прошлое */
    const reachFor = (at: THREE.Vector3, act: () => void, stay = false) => {
      const w = walker!;
      if (w.press && !w.press.done) w.press.act();
      if (!avatar || reduced) {
        w.press = null;
        return act();
      }
      w.press = { act, k: 0, spent: 0, done: false, at, stay };
    };
    const touch = (lamp: number) => reachFor(hall.switches.keyAt(lamp), () => {
        hall.switches.toggle(lamp);
        online?.lamp(lamp, hall.switches.state()[lamp]); // в общем зале свет один на всех
        if (!hall.switches.state().some(Boolean)) cb.current.quest.dark();
      });
    let list = { day: "", things: thingsFor("") };
    let thingId: ThingId | null = null;
    const offerThing = (next: ThingId | null) => {
      if (next !== thingId) setThing((thingId = next));
    };
    /** Открыть или закрыть дверь: рука тянется к ручке, а того, кого створка задела, она мягко отодвигает */
    const swing = (key: string, handle: { x: number; y: number; z: number }, slam = false) =>
      reachFor(new THREE.Vector3(handle.x, handle.y, handle.z), () => {
        const w = walker;
        const open = !slam && !doorOpen(key);
        setDoor(key, open, slam);
        if (open) play("creak");
        if (open && key === GATE.key) cb.current.quest.tried("gate");
        haptic("tap");
        if (w) {
          const to = escape(w.at, w.feet, slam ? undefined : key);
          if (to !== w.at) w.slip = to;
        }
      }, true); // с места не сходит: ручка открытой двери — в соседней комнате, за ней человек ушёл бы сам
    /** Что стукнуло за кадр: звук, а от хлопка рядом вздрагивает и камера */
    const hear = () => {
      const w = walker;
      let loud = Infinity;
      for (const k of knocks.splice(0)) {
        const far = w ? Math.hypot(k.x - w.at.x, k.z - w.at.z, (k.y - w.feet - 1) * 2) : Infinity;
        if (k.kind === "slam") loud = Math.min(loud, far);
        else play(k.kind, far);
      }
      // у двойной двери стучат обе створки, а слышен один удар
      if (loud === Infinity || !w) return;
      play("slam", loud);
      if (loud < 3) haptic("heavy");
      if (!reduced) w.quake = Math.max(w.quake, 1 / (1 + (loud / 2.5) ** 2));
      invalidate();
    };
    const aimAt = (at: { x: number; y: number }) => {
      camera.updateMatrixWorld();
      ray.setFromCamera(new THREE.Vector2(at.x * 2 - 1, 1 - at.y * 2), camera);
    };
    /** Щёлкнуть: кнопкой, нажатием на саму клавишу или прицелом; closest — прицел прощает промах */
    const flip = (lamp: number | null, at: { x: number; y: number } | null, closest: boolean) => {
      const { hits } = hall.switches;
      if (lamp !== null) return touch(lamp);
      if (!at) return;
      aimAt(at);
      const [hit] = ray.intersectObjects(hits, false);
      if (hit) return touch(hits.indexOf(hit.object as THREE.Mesh));
      if (!closest) return;
      const off = hits.map((o) => ray.ray.distanceToPoint(o.getWorldPosition(new THREE.Vector3())));
      touch(off.indexOf(Math.min(...off)));
    };
    let avatar: Avatar | null = null;
    let wanted: Look | null = null;
    let serverVersion = 0;
    const heading = new THREE.Vector3();
    /** где руки держат стул, в осях фигуры */
    const carried = { L: new THREE.Vector3(), R: new THREE.Vector3(), k: { L: 1, R: 1 } };
    const headed = createHeading();
    const { damp, clamp, lerp } = THREE.MathUtils;
    /** что было на кнопках света, пока рука тянется к выключателю */
    let kept: LampState = null;
    const steadyNow = (w: NonNullable<typeof walker>) => !w.chair && !w.air && !w.hug;
    const near = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
    /** За рулём: джойстик — газ и руль, камера едет за машиной */
    const stepDrive = (dt: number): boolean => {
      const w = walker!;
      const inp = walkInput.current;
      const car = errands.car()!;
      const was = car.yaw;
      const passenger = errands.riding();
      const inside = cabinRef.current;
      const hit = passenger ? 0 : errands.drive(dt, inp.ahead, inp.side, others.people().filter((p) => p.seat < DRIVER), inp.brake);
      if (hit > 1) {
        play("slam", 4);
        haptic("heavy");
        if (!reduced) w.quake = Math.min(1, hit / 5);
      }
      if (inp.jump && !passenger && errands.honk()) cb.current.quest.tried("gate");
      if (inp.say !== null) online?.say(inp.say);
      const turned = inp.lookX !== 0 || inp.lookY !== 0;
      Object.assign(w, turn(w, inp.lookX, inp.lookY, 0.5));
      w.yaw += car.yaw - (passenger ? w.body : was);
      // не крутят головой — камера сама встаёт за машину; назад — смотрит назад
      // на скорости камера держится за машиной крепче; в заносе смотрит туда, куда летим, — машину видно боком
      const lat = (car as { lat?: number }).lat ?? 0;
      const heads = car.yaw - (car.v > 2 && !inside ? Math.atan2(lat, car.v) * 0.7 : 0);
      if (!turned && Math.abs(car.v) > 0.3) w.yaw += near(w.yaw, heads) * (1 - Math.exp(-dt * (1.6 + Math.abs(car.v) * 0.2)));
      w.pitch = clamp(turned ? w.pitch : damp(w.pitch, inside ? -0.09 : -0.2, 1.5, dt), -0.9, inside ? 0.4 : 0.15);
      w.zoom = clamp(w.zoom * inp.zoom, 1.1, 3.6);
      Object.assign(w, { at: { x: car.x, z: car.z }, feet: car.y, body: car.yaw, pace: 0, up: 0, air: false, chair: null, press: null, hug: null, slip: null, low: 0 });
      w.pray.on = false;
      Object.assign(w.pray, { k: 0, kneel: 0 });
      const exit = inp.act || inp.use || inp.door;
      Object.assign(inp, { lookX: 0, lookY: 0, zoom: 1, act: false, jump: false, pray: false, kneel: false, hug: false, yes: null, gift: null, reply: null, lamp: null, door: false, slam: false, take: false, tap: null, say: null, gave: false, use: false });
      if (exit) {
        const spot = Math.abs(car.v) > 1.5 ? null : errands.leave();
        if (spot) {
          Object.assign(w, { at: spot, feet: floorAt(spot, car.y), yaw: car.yaw, pitch: -0.08 });
          setDriving(false);
          setRiding(false);
          engine(null);
          return true;
        }
        setToast(Math.abs(car.v) > 1.5 ? "Сначала остановитесь" : "Здесь двери не открыть. Отъедьте немного");
      }
      const cosP = Math.cos(w.pitch);
      heading.set(-Math.sin(w.yaw) * cosP, Math.sin(w.pitch), -Math.cos(w.yaw) * cosP);
      // разогнались — камера чуть отстаёт
      const want = 2.6 + w.zoom + (reduced ? 0 : Math.min(1.4, Math.abs(car.v) * 0.028));
      const eyes = (d: number) => {
        // сзади тесно — камера поднимается над крышей, иначе она оказалась бы в салоне
        const p = { x: car.x - heading.x * d, y: car.y + 1.6 - heading.y * d + Math.max(0, 2.4 - d) * 0.3, z: car.z - heading.z * d };
        p.y = Math.max(p.y, floorAt(p, w.feet + 0.6) + 0.4);
        return p;
      };
      const free = leash(eyes, want, others.people().filter((p) => p.seat < DRIVER));
      const reach = free < want ? Math.max(0, free - 0.15) : want;
      w.boom = Math.min(free, damp(w.boom, reach, reach < w.boom ? 14 : 4, dt));
      w.quake = w.quake < 0.02 ? 0 : damp(w.quake, 0, 7, dt);
      camera.position.copy(inside ? errands.eye() : eyes(w.boom));
      camera.position.y += Math.sin(performance.now() * 0.09) * w.quake * (inside ? 0.02 : 0.05);
      if (!reduced) {
        // на большой скорости мелко дрожит
        const rush = clamp((Math.abs(car.v) - 22) / 45, 0, 1) * (inside ? 0.008 : 0.022);
        camera.position.x += Math.sin(performance.now() * 0.071) * rush;
        camera.position.y += Math.sin(performance.now() * 0.113) * rush;
      }
      errands.cabin(inside, (car as { wheel?: number }).wheel ?? 0);
      const shown = String(kmh(car.v));
      if (speed.current && speed.current.textContent !== shown) speed.current.textContent = shown;
      const slide = lat;
      // очки за занос: копятся, пока несёт, и гаснут через секунду; удар всё сжигает
      const d = drift.current;
      if (Math.abs(slide) > 1.6 && Math.abs(car.v) > 4) Object.assign(d, { score: d.score + Math.abs(slide) * Math.abs(car.v) * dt, left: 1.4 });
      else d.left = Math.max(0, d.left - dt);
      if (hit > 1 || !d.left) Object.assign(d, { score: 0, left: 0 });
      const points = d.score >= 5 ? `Занос ${Math.round(d.score)}` : "";
      if (score.current && score.current.textContent !== points) score.current.textContent = points;
      engine({ speed: car.v, gas: passenger ? 0 : inp.ahead, slide });
      controls.target.copy(camera.position).add(heading);
      camera.lookAt(controls.target);
      // чем быстрее, тем шире угол: так чувствуется скорость
      const wide = w.fov + (inside ? 12 : 0) + (reduced ? 0 : Math.min(16, Math.abs(car.v) * 0.6));
      if (camera.fov !== wide) {
        camera.fov = Math.abs(camera.fov - wide) < 0.05 ? wide : damp(camera.fov, wide, 7, dt);
        camera.updateProjectionMatrix();
      }
      hall.hideAvatar();
      for (const clear of [offer, offerLights, offerDoor, offerThing, offerJob]) clear(null);
      offerTithe(false);
      offerDesk(false);
      online?.send({ x: car.x, z: car.z, feet: car.y, yaw: car.yaw, sit: 1, low: 0, pray: 0, hold: 0, kneel: 0, air: false, seat: (passenger ? PASSENGER : DRIVER) + errands.carIndex()!, out: 0 });
      return Math.abs(car.v) > 0 || slide !== 0 || Math.abs(inp.ahead) > 0.05 || turned || w.quake > 0 || d.left > 0 || Math.abs(near(w.yaw, heads)) > 0.01 || Math.abs(w.boom - reach) > 0.01 || camera.fov !== wide;
    };
    const dodge = new THREE.Vector3();
    const stepWalk = (dt: number) => {
      const w = walker!;
      if (errands.car()) {
        cam.finder(false);
        cam.carry(w.at, w.feet, w.body, true);
        return stepDrive(dt);
      }
      const inp = walkInput.current;
      // чужая машина не проходит сквозь человека, а отодвигает его
      if (!w.chair && !w.hug) w.at = bump(w.at, hall.traffic());
      // обнимаются — камера отходит в сторону и показывает обоих
      const hugging = w.hug;
      // за рулём, на стуле и в объятиях не снимают
      if (cam.view().finder && (w.chair || hugging || heldChair())) cam.finder(false);
      const lensOn = lensRef.current;
      const own = lensOn ? lensOn === "front" : (cb.current.ownEyes || cam.view().finder) && !hugging;
      // палец присылает движение неровными порциями: расходуем его за два-три кадра, тогда поворот идёт плавно
      w.spin.x += inp.lookX;
      w.spin.y += inp.lookY;
      const take = reduced ? 1 : 1 - Math.exp(-dt * SPIN);
      const rest = Math.hypot(w.spin.x, w.spin.y) * (1 - take) < 0.5 ? 1 : take;
      const [lookX, lookY] = [w.spin.x * rest, w.spin.y * rest];
      w.spin.x -= lookX;
      w.spin.y -= lookY;
      const turned = lookX !== 0 || lookY !== 0;
      Object.assign(w, turn(w, lookX, lookY, own ? 1.45 : 1.1));
      w.zoom = clamp(w.zoom * inp.zoom, 1.1, 3.6);
      const { act, jump, lamp, door, slam, tap, pray: asked, kneel: kneeled, say, gave } = inp;
      if (inp.hug) {
        const who = others.nearest(w.at.x, w.at.z, w.feet, HUG_REACH);
        if (w.chair) setToast("Встаньте, чтобы обняться");
        else if (!online?.me) setToast("Обнять можно, когда в зале есть другие люди");
        else if (serverVersion < 4) setToast("Объятия заработают после обновления сервера прогулки");
        else if (who === null) setToast("Подойдите ближе к человеку");
        else {
          online.hug("ask", who);
          setToast("Приглашение отправлено");
        }
      }
      if (inp.yes !== null) online?.hug("yes", inp.yes);
      if (inp.reply) {
        if (inp.reply.yes && w.chair) w.chair.leaving = true; // сидел — встаёт
        online?.answer(inp.reply.from, inp.reply.yes);
      }
      if (inp.gift !== null) giveTo(inp.gift);
      if (say !== null) {
        online?.say(say);
        if (say !== SALAM || !greet()) waved = performance.now();
      }
      if (inp.take && errands.carries()) setToast("Руки заняты: сначала отнесите вещь");
      else if (inp.take && steadyNow(w)) {
        if (heldChair()) {
          const mine = heldChair()!;
          if (dropChair(w.at, w.body, w.feet)) {
            if (!astray(mine)) cb.current.quest.tried("lift");
            play("chair", 2);
            haptic("tap");
          } else setToast("Здесь стул не поставить");
        } else {
          const c = chairAhead(w.at, w.yaw, vacant, w.feet)?.loose;
          if (c && takeChair(c)) haptic("tap");
        }
      }
      const load = heldChair();
      const reachable = !w.chair && atSwitches(w.at, w.yaw, w.feet);
      const seatNear = !w.chair && !w.air && !load ? chairAhead(w.at, w.yaw, vacant, w.feet) : null;
      const idle = !w.chair && !w.air && !w.press && !w.hug && !load;
      const plate = idle && !reachable ? switchAhead(w.at, w.yaw, w.feet) : null;
      const leaf = idle ? doorAhead(w.at, w.yaw, w.feet) : null;
      if (reachable) flip(lamp, tap ?? (act && !seatNear ? { x: 0.5, y: 0.5 } : null), !tap);
      offerLights(reachable ? hall.switches.state().map((on, i) => ({ name: LAMPS.groups[i].name, on })) : plate ? plate.rooms.map((name) => ({ name, on: roomLights.on(name) })) : w.press ? kept : null);
      kept = reachable || plate || w.press ? (JSON.parse(lightsKey) as LampState) : null;
      if (plate && lamp !== null && plate.rooms[lamp]) {
        const name = plate.rooms[lamp];
        reachFor(new THREE.Vector3(plate.x, plate.y, plate.z), () => {
          roomLights.set(name, !roomLights.on(name));
          haptic("tap");
        });
      }
      // дверь зала заперта, пока коридор не пришёл: говорим об этом, а то кажется, что выхода нет
      if (!isOpen("corridor") && performance.now() > waitNote && w.at.z > VENUE_BACK - 1.2 && Math.abs(w.at.x - CORRIDOR.door.x) < 1.2) {
        waitNote = performance.now() + 8000;
        setToast("Коридор ещё загружается. Подождите немного");
      }
      const waiting = idle && performance.now() > waitNote ? waitsAhead(w.at, w.yaw, w.feet) : null;
      if (waiting && waiting !== "corridor.hall") {
        waitNote = performance.now() + 8000;
        setToast("За этой дверью ещё загружается. Подождите немного");
      }
      if (!w.press || w.press.done) offerDoor(leaf ? (leaf.open ? "close" : "open") : null);
      // дверь: кнопкой, клавишей «действие», если рядом нет стула, или нажатием на саму створку
      const pushDoor = door || (act && !seatNear);
      if (slam && leaf?.open) swing(leaf.key, leaf.handle, true);
      else if (pushDoor && leaf) swing(leaf.key, leaf.handle);
      else if (act && !seatNear && !leaf && plate) {
        const [name] = plate.rooms;
        reachFor(new THREE.Vector3(plate.x, plate.y, plate.z), () => roomLights.set(name, !roomLights.on(name)));
      } else if (tap && idle && !reachable) {
        aimAt(tap);
        const doors = hall.leaves();
        const [hit] = ray.intersectObjects(doors.map((d) => d.mesh), false);
        const touched = hit && hit.distance < DOOR_TAP + w.boom && doors.find((d) => d.mesh === hit.object);
        if (touched && !doorWaits(touched.key)) swing(touched.key, leaf?.key === touched.key ? leaf.handle : hit.point);
      }
      const boxAhead = !w.chair && atTithe(w.at, w.yaw, w.feet);
      offerTithe(boxAhead);
      if (boxAhead && tap) {
        aimAt(tap);
        if (ray.intersectObject(hall.tithe.hit, false).length) cb.current.tithe();
      }
      const { quest } = cb.current;
      if (list.day !== quest.day) list = { day: quest.day, things: thingsFor(quest.day) };
      // вещи лежат в зале и у сцены, под ними другой этаж
      const upstairs = w.feet > -0.6;
      const ahead = upstairs && !w.chair && !w.air && !w.hug && !load ? thingAhead(list.things, w.at, w.yaw, quest.here) : null;
      // поручение важнее остальных вещей рядом
      const spotNow = { ...w.at, yaw: w.yaw, feet: w.feet };
      const errand = idle && !cam.view().finder ? (errands.offer(spotNow) ?? cam.offer(spotNow)) : null;
      offerJob(errand);
      offerThing(ahead?.id ?? null);
      const point = ahead && !errand && new THREE.Vector3(ahead.x, ahead.y, ahead.z);
      if (tap && !reachable && !boxAhead) aimAt(tap);
      const wants = inp.use || (tap && !reachable && errand && ray.ray.distanceToPoint(errand.at) < 0.5);
      if (errand && wants) {
        if (errand.kind === "touch") reachFor(errand.at, errand.run, true);
        else errand.run();
        if (errands.car()) {
          setDriving(true);
          setRiding(errands.riding());
          w.yaw = w.body = errands.car()!.yaw;
        }
      } else if (point && (inp.use || (tap && !reachable && ray.ray.distanceToPoint(point) < 0.5))) reachFor(point, () => cb.current.quest.use(ahead.id), true);
      else if (tap && !reachable && !boxAhead) {
        const who = others.at(ray.ray, MEET_M);
        if (who !== null) cb.current.meet(online?.others.get(who)?.nick ?? "");
      }
      if (upstairs) quest.passing(w.at, w.yaw);
      if (gave && !w.chair) reachFor(hall.tithe.slot, () => hall.tithe.drop());
      Object.assign(inp, { lookX: 0, lookY: 0, zoom: 1, act: false, jump: false, pray: false, kneel: false, hug: false, yes: null, gift: null, reply: null, lamp: null, door: false, slam: false, take: false, tap: null, say: null, gave: false, use: false });

      const push = Math.hypot(inp.side, inp.ahead);
      const steady = !w.air && !w.chair;
      if (load && act) inp.take = true; // «действие» со стулом в руках его ставит
      if (w.chair) w.chair.leaving ||= act || jump || push > 0.35;
      else if (act && steady) {
        if (seatNear) w.chair = { seat: seatNear, k: 0, leaving: false, last: w.at, free: false };
      } else if (jump && steady && !load) {
        w.up = WALK.jump;
        w.air = true;
      }

      // молитва: первый шаг, прыжок, стул или повторное нажатие её заканчивают
      const p = w.pray;
      let glancing = false;
      const calm = !w.air && push < 0.05 && !inp.low && !w.hug;
      if (kneeled && w.chair) setToast("Встаньте, чтобы опуститься на колени");
      if ((asked || kneeled) && !p.on && calm && (!w.chair || (!kneeled && w.chair.k === 1 && !w.chair.leaving))) Object.assign(p, { on: true, free: false, was: w.pitch, knees: kneeled });
      else if (p.on && kneeled && !p.knees && !w.chair) p.knees = true; // молился стоя — опустился на колени
      else if (p.on && (asked || kneeled || jump || act || inp.low || w.air || push > 0.05 || w.chair?.leaving)) p.on = false;
      if (p.on && turned) p.free = true;
      p.k = clamp(p.k + ((p.on ? 1 : -1) * dt) / (reduced ? 0.01 : 0.9), 0, 1);
      p.kneel = clamp(p.kneel + ((p.on && p.knees ? 1 : -1) * dt) / (reduced ? 0.01 : 0.9), 0, 1);
      if (!p.free && p.k > 0) {
        // своими глазами видно сложенные руки; со стороны камера обходит человека и показывает его спереди
        const [tilt, round] = [p.on ? (own ? -1.12 : -0.12) : p.was, p.on && !own ? near(w.yaw, w.body + 2.5) : 0];
        w.pitch = damp(w.pitch, tilt, 4, dt);
        w.yaw += round * (1 - Math.exp(-dt * 2.2));
        glancing = Math.abs(w.pitch - tilt) > 0.004 || Math.abs(round) > 0.004;
      }
      showPraying(p.on);
      showKneeling(p.on && p.knees);

      // объятие: подойти, повернуться друг к другу; шаг джойстиком или стул его прерывают
      const g = w.hug;
      const since = g ? performance.now() - g.at : 0;
      if (!!g !== together) setMeeting((together = !!g));
      const caller = called && others.where(called.to);
      if (called && (!caller || g || w.chair || push > 0.2 || inp.lookX || performance.now() - called.since > 1600)) called = null;
      else if (called && caller && performance.now() - called.since > 250) {
        const ease = 1 - Math.exp(-dt * 5);
        w.yaw += near(w.yaw, Math.atan2(w.at.x - caller.x, w.at.z - caller.z)) * ease;
        w.pitch = damp(w.pitch, -0.3, 5, dt);
      }
      const d = g?.deal;
      if (d) {
        const now = performance.now();
        if (d.of.state === "ask" && typeof g.with !== "number" && now - d.of.asked > (d.of.item === PROPOSE ? 3200 : 1700)) {
          g.with.replies(d.of, now);
          answered(d.of, "give");
        }
        // вещь перешла из рук в руки
        if (d.of.state === "yes" && !d.passed && now - d.of.at > passMs(d.of.item)) {
          d.passed = true;
          haptic("tap");
          cb.current.gave(giftBit(d.of.item), d.role === "take" || d.of.item === PROPOSE);
        }
      }
      const lasts = !g ? 0 : d ? (d.of.state === "ask" ? ANSWER_MS : d.of.at - g.at + dealMs(d.of)) : g.shake ? SHAKE_MS : HUG_MS;
      const quits = push > 0.2 || !!w.chair || jump;
      if (g && (since > lasts || quits)) {
        w.hug = null;
        w.yaw = g.yaw;
        if (d?.of.state === "ask" && typeof g.with === "number") online?.offer(g.with, 0); // не дождался или передумал
        else if (d?.of.state === "yes" && d.of.item === PROPOSE && !quits && typeof g.with === "number") startMeet(g.with, false);
      } else if (g) {
        const [tx, tz] = [g.x - w.at.x, g.z - w.at.z];
        const far = Math.hypot(tx, tz);
        if (far > 0.01 && dt > 0) {
          const stride = Math.min(1, (1.4 * dt) / far);
          const next = move(w.at, tx * stride, tz * stride, w.feet);
          w.way += Math.hypot(next.x - w.at.x, next.z - w.at.z);
          w.at = next;
        }
        w.body += near(w.body, g.yaw) * (1 - Math.exp(-dt * 10));
        if (g.shake && !g.clapped && since > 860) {
          g.clapped = true;
          play("clap");
          haptic("tap");
        }
        const ease = 1 - Math.exp(-dt * 5);
        w.yaw += near(w.yaw, g.yaw + (g.shake ? 1.05 : d?.role === "take" ? -1.2 : 1.2)) * ease;
        w.pitch = damp(w.pitch, d ? -0.24 : -0.12, 5, dt);
        w.zoom = Math.max(w.zoom, d ? 2.1 : 1.7);
      }

      // разгон и остановка мягкие, поэтому шаг не дёргает камеру; назад и пригнувшись не бегают
      const running = inp.run && inp.ahead > 0.3 && !inp.low;
      const speed = push * (inp.low ? WALK.sneak : running ? WALK.run : WALK.speed);
      if (!w.chair) w.pace = damp(w.pace, speed, w.air ? 2.5 : 10, dt);
      const was = w.at;
      if (w.slip) {
        const [tx, tz] = [w.slip.x - w.at.x, w.slip.z - w.at.z];
        const far = Math.hypot(tx, tz);
        const k = Math.min(1, (2.4 * dt) / (far || 1));
        w.at = { x: w.at.x + tx * k, z: w.at.z + tz * k };
        w.way += far * k;
        if (k === 1) w.slip = null;
      } else if (push > 0 && dt > 0 && !w.chair) {
        const [sin, cos] = [Math.sin(w.yaw), Math.cos(w.yaw)];
        const k = (w.pace * dt) / push;
        const next = move(w.at, (inp.side * cos - inp.ahead * sin) * k, (-inp.side * sin - inp.ahead * cos) * k, w.feet, w.air ? 0 : w.pace);
        if (pushing.count) w.pace = Math.min(w.pace, 0.75); // стул толкают медленнее, чем идут
        if (!w.air) w.way += Math.hypot(next.x - w.at.x, next.z - w.at.z);
        w.at = next;
      }

      if (load && partAt(w.at, w.feet) !== load.part) {
        w.at = was; // стул остаётся в своей комнате
        if (push > 0 && toasted !== load) setToast((toasted = load) && "Стул лучше оставить в этой комнате");
      }

      // выключатель: человек подходит на длину руки, нажимает пальцем и убирает руку
      const key = w.press;
      if (key) {
        const [tx, tz] = [key.at.x - w.at.x, key.at.z - w.at.z];
        const far = Math.hypot(tx, tz);
        key.spent += dt;
        if (!key.done && !key.stay && far > ARM && push < 0.05 && dt > 0) {
          const stride = Math.min(far - ARM, 1.7 * dt) / far;
          const next = move(w.at, tx * stride, tz * stride, w.feet);
          w.way += Math.hypot(next.x - w.at.x, next.z - w.at.z);
          w.at = next;
        }
        if (!own) w.body += near(w.body, Math.atan2(-tx, -tz)) * (1 - Math.exp(-dt * 10));
        const close = key.stay || far < ARM + 0.35;
        key.k = clamp(key.k + (key.done ? -dt / 0.4 : close ? dt / 0.32 : 0), 0, 1);
        if (!key.done && (key.k === 1 || key.spent > 1.5 || push > 0.35)) {
          key.act();
          key.done = true;
        }
        if (key.done && key.k === 0) w.press = null;
      }

      // высота: ступеньки плавно, край сцены и прыжок — по законам падения
      const floor = floorAt(w.at, w.feet);
      if (!w.air && w.feet - floor > WALK.climb) w.air = true;
      if (w.air) {
        w.up -= WALK.gravity * dt;
        w.feet += w.up * dt;
        if (w.up <= 0 && w.feet <= floor) {
          w.dip = Math.min(1, -w.up / 4);
          Object.assign(w, { feet: floor, up: 0, air: false });
        }
      } else w.feet = Math.abs(floor - w.feet) < 0.003 ? floor : damp(w.feet, floor, 12, dt);
      w.dip = w.dip < 0.01 ? 0 : damp(w.dip, 0, 9, dt);

      // стул: человек плавно переходит на него и обратно
      let here = w.at;
      let [sit, hold, out] = [0, 0, 0];
      if (w.chair) {
        const c = w.chair;
        c.k = clamp(c.k + ((c.leaving ? -1.25 : 1) * dt) / (reduced ? 0.01 : SIT_SECONDS), 0, 1);
        // двое сели разом: место остаётся за тем, кто пришёл в зал раньше
        const rival = others.sitter(c.seat.id);
        if (rival !== null && online?.me && rival < online.me && !c.leaving) {
          c.leaving = true;
          setToast("Это место уже заняли");
        }
        const now = sitting(w.at, c.seat, c.k);
        hall.pullChair(c.seat.id, now.out);
        ({ sit, hold, out } = now);
        here = now;
        // обходит стул своими ногами: шаги по пройденному пути
        const gone = Math.hypot(now.x - c.last.x, now.z - c.last.z);
        c.last = now;
        w.way += gone * (1 - sit);
        w.pace = dt > 0 ? damp(w.pace, Math.min(1.6, gone / dt) * (1 - sit), 12, dt) : w.pace;
        // сначала человек смотрит на стул, который отодвигает, потом на стол; если крутит головой сам — не мешаем
        if (turned) c.free = true;
        if (!c.leaving && !c.free && c.k < 1) {
          const early = c.k < 0.34;
          const [tx, tz] = [c.seat.x + Math.sin(c.seat.yaw) * now.out, c.seat.z + Math.cos(c.seat.yaw) * now.out];
          const to = early ? Math.atan2(here.x - tx, here.z - tz) : c.seat.yaw;
          w.yaw += near(w.yaw, to) * (1 - Math.exp(-dt * 6));
          w.pitch = damp(w.pitch, early ? (own ? -0.75 : -0.2) : own ? -0.2 : -0.12, 5, dt);
        }
        // сидя своими глазами назад сквозь себя не оглянуться
        if (own && sit > 0.5) w.yaw = c.seat.yaw + clamp(near(c.seat.yaw, w.yaw), -1.9, 1.9);
        if (c.leaving && c.k === 0) w.chair = null;
      }
      const low = inp.low && !w.chair ? 1 : 0;
      w.low = Math.abs(low - w.low) < 0.005 ? low : damp(w.low, low, 14, dt);
      const tall = lerp(lerp(WALK.eye, WALK.low, w.low), WALK.seated, sit);
      const mate = w.hug?.deal ? placeOf(w.hug.with) : null;
      const gift = w.hug?.deal && mate ? dealPose(w.hug.deal.of, w.hug.deal.role, performance.now(), { ...w.at, feet: w.feet }, w.body, mate) : null;
      const kneel = Math.max(THREE.MathUtils.smoothstep(p.kneel, 0, 1), gift?.kneel ?? 0);
      const eye = w.feet + tall - w.dip * 0.16 - kneel * 0.46;

      const cosP = Math.cos(w.pitch);
      heading.set(-Math.sin(w.yaw) * cosP, Math.sin(w.pitch), -Math.cos(w.yaw) * cosP);
      if (w.chair) w.body += near(w.body, w.chair.seat.yaw) * (1 - Math.exp(-dt * 9));
      else if (push > 0.05 && !own) {
        // персонаж поворачивается туда, куда идёт, камера остаётся за его спиной
        w.body += near(w.body, w.yaw - Math.atan2(inp.side, inp.ahead)) * (1 - Math.exp(-dt * 9));
        if (inp.ahead > 0.2 && !turned) w.yaw -= inp.side * 0.55 * dt; // камера плавно доворачивает за шагом
      }
      if (lensOn === "self" && !w.chair && !w.hug) w.body = w.yaw; // человек смотрит в свою камеру
      const behind = avatar && !own;
      if (own && !w.chair && !w.hug) w.body = w.yaw; // в зеркале человек смотрит туда же, куда и камера
      // камера стоит сзади и чуть правее плеча; проверяем ровно этот отрезок, иначе она заходит за стену
      const [rx, rz] = [Math.cos(w.yaw), -Math.sin(w.yaw)];
      const ground = floorAt(here, w.feet);
      const roof = ceilingAt(here, w.feet);
      /** где окажется камера, отойдя на d: на лестнице ступени позади выше, под аркой потолок ниже */
      const eyes = (d: number) => {
        const side = SHOULDER * d;
        const p = { x: here.x + rx * side - heading.x * d, y: eye - 0.12 * Math.min(1, d / 0.75) - heading.y * d, z: here.z + rz * side - heading.z * d };
        p.y = Math.min(Math.max(p.y, Math.max(ground, floorAt(p, w.feet + 0.6)) + 0.35), ceilingAt(p, w.feet), roof);
        return p;
      };
      const [bx, bz] = [rx * SHOULDER - heading.x, rz * SHOULDER - heading.z];
      const slant = Math.hypot(bx, bz) || 1;
      const free = behind ? leash(eyes, Math.min(w.zoom, clearance(here, bx / slant, bz / slant, w.zoom * slant, w.feet) / slant), others.people()) : 0;
      const reach = free < w.zoom ? Math.max(0, free - 0.1) : free;
      // дальше free камеры не бывает ни на один кадр: за ним стена. До reach она подходит плавно, отходит ещё плавнее
      w.boom = Math.min(behind ? free : Infinity, damp(w.boom, reach, reach < w.boom ? 22 : 5, dt));
      if (Math.abs(w.boom - reach) < 0.004) w.boom = reach;
      const third = Math.min(1, w.boom / 0.75);
      // шаг виден глазами: голова чуть качается вверх-вниз и из стороны в сторону
      const sway = reduced || w.air ? 0 : Math.min(1, w.pace / WALK.speed) * (1 - third);
      const bob = Math.sin(w.way * 8.85) * 0.012 * sway;
      const lean = Math.sin(w.way * 4.42) * 0.007 * sway;
      w.quake = w.quake < 0.02 ? 0 : damp(w.quake, 0, 7, dt);
      const jolt = Math.sin(performance.now() * 0.09) * w.quake * 0.022;
      camera.position.copy(eyes(w.boom));
      camera.position.x += rx * lean;
      camera.position.y = Math.min(camera.position.y + bob + jolt, roof);
      camera.position.z += rz * lean;
      if (own && w.chair) {
        // сидя голова чуть впереди туловища
        camera.position.x -= Math.sin(w.chair.seat.yaw) * LEAN * sit;
        camera.position.z -= Math.cos(w.chair.seat.yaw) * LEAN * sit;
      }
      // лицом в ветках или под низкой балкой голова чуть отклоняется, чтобы не смотреть изнутри вещи
      const room = w.boom < 0.3 ? eyeRoom(camera.position) : null;
      if (room) aside.copy(room).sub(camera.position);
      else aside.set(0, 0, 0);
      const dodging = dodge.distanceTo(aside) > 0.004;
      if (dodging) dodge.lerp(aside, 1 - Math.exp(-dt * 16));
      else dodge.copy(aside);
      camera.position.add(dodge);
      controls.target.copy(camera.position).add(heading);
      camera.lookAt(controls.target);
      // на бегу обзор чуть шире: скорость чувствуется
      const wide = w.fov + (running && w.pace > WALK.speed && !reduced ? 3 : 0);
      if (camera.fov !== wide) {
        camera.fov = Math.abs(camera.fov - wide) < 0.05 ? wide : damp(camera.fov, wide, 7, dt);
        camera.updateProjectionMatrix();
      }
      // своими глазами видно собственное тело: оно чуть позади камеры, иначе в кадр лезут плечи
      const level = [[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([i, j]) => Math.abs(floorAt({ x: here.x + i, z: here.z + j }, w.feet) - ground) < 0.05);
      const back = w.boom > 0.55 ? 0 : (0.29 + w.low * 0.06) * (1 - sit) * (1 - 0.85 * (w.press?.k ?? 0)); // тянется к выключателю — подаётся вперёд
      hall.moveAvatar({ x: here.x + Math.sin(w.yaw) * back, z: here.z + Math.cos(w.yaw) * back }, ground, w.body, w.boom <= 0.55 && watchRef.current === null && lensOn !== "self", w.feet, level);
      const air = w.air ? clamp((w.feet - floor) / 0.25, 0, 1) : 0;
      const crouched = Math.max(w.low, w.dip * 0.5);
      const prayer = THREE.MathUtils.smoothstep(p.k, 0, 1);
      const greeting = performance.now() - waved;
      const wave = greeting < 1700 && prayer < 0.1 ? THREE.MathUtils.smoothstep(Math.min(greeting, 1700 - greeting), 0, 300) : 0;
      const press = w.press ? THREE.MathUtils.smoothstep(w.press.k, 0, 1) : 0;
      const spot = avatar && w.press ? avatar.root.worldToLocal(w.press.at.clone()) : undefined;
      const met = w.hug ? performance.now() - w.hug.at : -1;
      const hug = w.hug && !w.hug.shake && !w.hug.deal ? hugAt(met) : 0;
      const pal = w.hug?.shake ? placeOf(w.hug.with) : null;
      const clasp = shakeAt(pal ? met : -1);
      const points = pal && clasp.k ? shakePoints({ ...here, feet: w.feet }, w.body, pal, clasp.y) : null;
      if (load) {
        holdChair(here, w.body, w.feet);
        const off = Math.hypot(load.x - here.x, load.z - here.z) - load.d / 2;
        for (const s of ["L", "R"] as const) carried[s].set((s === "L" ? -1 : 1) * (load.w / 2 - 0.03), 0.66 + LIFT, -Math.max(0.2, off));
      }
      // вещь из поручения: в руках, пока человек стоит, идёт или приседает
      const held = load ? null : errands.carry(here, w.feet - crouched * 0.3, w.body, !!w.chair || !!w.hug || prayer > 0.05 || !!w.press);
      const filming = cam.carry(here, w.feet - crouched * 0.3, w.body, !!load || !!held || errands.carries() || !!w.chair || !!w.hug || prayer > 0.05 || !!w.press || wave > 0);
      notice(w);
      avatar?.pose(w.way, w.pace, reduced ? 0 : performance.now() / 1000, { sit, low: crouched * (1 - air), air, hold, grasp: load ? carried : (held ?? filming ?? undefined), shake: points ? { ...clasp, ...points, k: clasp.k * points.near, pat: clasp.pat * points.near } : undefined, pray: prayer, wave, press, reach: spot, kneel, hug, dir: headed(here.x, here.z, w.body), ground: level && w.feet === floor ? undefined : under(floorAt, here, w.body, w.feet), ...(gift && { ...gift, kneel }) });
      if (online?.others.size && performance.now() - togetherAt > 500) {
        togetherAt = performance.now();
        cb.current.quest.together({ x: here.x, z: here.z, feet: w.feet, pray: prayer, seat: w.chair && !w.chair.leaving ? placeNumber(w.chair.seat.id) : -1 }, others.people());
      }
      online?.send({ x: here.x, z: here.z, feet: w.feet, yaw: w.body, sit, low: crouched, pray: prayer, hold, kneel: gift ? 0 : kneel, air: w.air, seat: w.chair ? placeNumber(w.chair.seat.id) : -1, out });
      offerDesk(!!w.chair && deskChair(w.chair.seat) && w.chair.k === 1 && !w.chair.leaving);
      offer(w.hug ? null : w.chair ? (w.chair.leaving ? null : "stand") : load ? "put" : seatNear ? (seatNear.loose && !pinned(seatNear.id) ? "sit" : "bench") : null);
      return (
        push > 0 || turned || !!(w.spin.x || w.spin.y) || act || w.quake > 0 || inp.take || !!w.press || !!w.slip || !!w.hug || !!called || (p.on && p.knees ? p.kneel < 1 : p.kneel > 0) || greeting < 1700 || glancing || (p.on ? p.k < 1 : p.k > 0) || lamp !== null || !!tap || w.pace > 0.02 || w.air || w.dip > 0 || w.feet !== floor || w.low !== low ||
        Math.abs(w.boom - reach) > 0.004 || dodging || camera.fov !== wide || (!!w.chair && (w.chair.leaving || w.chair.k < 1)) || (!reduced && !!(wearRef.current & GEAR.sparkler))
      );
    };
    const applyDpr = () => {
      if (pace.dpr === dpr) return;
      dpr = pace.dpr;
      keepDpr(dpr);
      renderer.setPixelRatio(dpr);
      // смена размера стирает холст: без этой строки на экране мелькнёт пустой кадр
      if (cb.current.active) renderer.render(hall.scene, camera);
    };
    const invalidate = () => {
      if (!frame && cb.current.active && !covered) frame = requestAnimationFrame(render);
    };

    // --- вступление: живой кадр церкви растворяется, камера влетает в зал. Один раз на устройстве, пропускается нажатием ---
    let intro = false;
    let disposed = false;
    const opened = performance.now();
    const startIntro = () => {
      const end = overview();
      const from = end.pos.clone().sub(end.target);
      from.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.75).multiplyScalar(0.62).setY(from.y * 0.55).add(end.target);
      intro = true;
      controls.enabled = false;
      camera.position.copy(from);
      camera.lookAt(end.target);
      hall.setInside(false);
      hall.follow(camera, end.target);
      // Шейдеры, текстуры и сетки уходят в видеопамять, пока на экране ещё церковь: полёт начинается без рывка
      const begin = () => {
        if (disposed || !intro) return;
        renderer.render(hall.scene, camera);
        introTimer = setTimeout(
          () => {
            setPhase("intro");
            last = 0;
            tween = { from: { pos: from, target: end.target, fov: end.fov }, to: end, at: 0, ms: FLIGHT_MS, done: endIntro };
            spent = 0;
            invalidate();
          },
          Math.max(0, CHURCH_MS - (performance.now() - opened)),
        );
      };
      const limit = new Promise((r) => setTimeout(r, 3000));
      Promise.race([renderer.compileAsync(hall.scene, camera), limit]).then(begin, begin);
    };
    let introTimer: ReturnType<typeof setTimeout> | undefined;
    const endIntro = () => {
      if (!intro) return;
      intro = false;
      spent = 0;
      clearTimeout(introTimer);
      try {
        localStorage.setItem(INTRO_KEY, "1");
      } catch {}
      const end = overview();
      tween = null;
      camera.position.copy(end.pos);
      controls.target.copy(end.target);
      camera.fov = end.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(end.target);
      controls.enabled = true;
      pace.reset();
      setPhase("ready");
      invalidate();
    };
    skip.current = () => {
      moved = true; // нажали, пока зал ещё грузится: вступления не будет, зал откроется сразу
      if (intro) return endIntro();
      try {
        localStorage.setItem(INTRO_KEY, "1");
      } catch {}
    };

    const measure = (ms: number) => {
      if (ms > 1000 || intro) return; // вкладка была в фоне; на вступлении чёткость не трогаем
      if (pace.frame(ms) === "slow" && !cb.current.forced) cb.current.onFail("slow");
      applyDpr();
    };

    let moved = false;
    const flyTo = (to: Pose, ms = 900, done?: () => void) => {
      moved = true;
      endIntro();
      controls.enabled = false;
      const from = { pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov };
      tween = { from, to, at: 0, ms: reduced ? 1 : ms, done };
      invalidate();
    };

    const aim = () => {
      camera.aspect = size.w / win.h;
      camera.setViewOffset(size.w, win.h, 0, -win.top, size.w, size.h);
    };
    const glide = (ms: number) => {
      if (win.top === goal.top && win.h === goal.h) return false;
      const near = Math.abs(win.top - goal.top) + Math.abs(win.h - goal.h) < 0.5;
      for (const k of ["top", "h"] as const) win[k] = near || reduced ? goal[k] : THREE.MathUtils.damp(win[k], goal[k], 9, ms / 1000);
      aim();
      return true;
    };
    const measureFrame = () => {
      const all = el.getBoundingClientRect();
      const free = area?.current?.getBoundingClientRect();
      const part = !before && free && free.height > 80;
      goal.top = part ? free.top - all.top : 0;
      goal.h = part ? free.height : all.height;
    };
    const resize = () => {
      if (covered) return; // откроется клавиатура меню — зал подстроится, когда его станет видно
      const { width, height } = el.getBoundingClientRect();
      if (!width || !height) return;
      const first = !size.w;
      const changed = width !== size.w || height !== size.h;
      Object.assign(size, { w: width, h: height });
      measureFrame();
      if (first) Object.assign(win, goal);
      if (changed) {
        renderer.setPixelRatio(dpr);
        renderer.setSize(width, height, false);
        aim();
        // смена размера стирает холст: рисуем сразу, иначе экран мигнёт
        if (cb.current.active && !first) renderer.render(hall.scene, camera);
      }
      invalidate();
    };

    applyLimits();
    resize();
    const home = overview();
    camera.position.copy(home.pos);
    controls.target.copy(home.target);
    camera.fov = home.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(home.target);

    const focusTable: Api["focusTable"] = (n, seatId) => {
      const t = TABLES.find((x) => x.number === n)!;
      const c = toWorld(t.x, t.y);
      const target = new THREE.Vector3(c.x, 0, c.z);
      if (seatId) {
        const s = seatById.get(seatId)!;
        const p = toWorld(s.x, s.y);
        target.lerp(new THREE.Vector3(p.x, 0, p.z), 0.35);
      }
      const dist = THREE.MathUtils.clamp(6.1 / (size.w / goal.h) ** 0.8, 6.1, 10);
      // сохраняем текущий разворот камеры, чтобы человек не терял ориентацию
      const yaw = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
      const dir = new THREE.Vector3(Math.sin(yaw) * 0.62, 0.9, Math.cos(yaw) * 0.62).normalize();
      flyTo({ pos: target.clone().addScaledVector(dir, dist), target, fov: 36 }, 750);
    };

    const pose = (): Pose => ({ pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov });
    const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
    /** Камера на месте, откуда начинается прогулка */
    const stand = (yaw: number) => {
      camera.fov = size.w / size.h < 0.8 ? 72 : 58;
      camera.updateProjectionMatrix();
      camera.position.set(WALK_START.x, floorAt(WALK_START) + WALK.eye, WALK_START.z);
      controls.target.set(camera.position.x - Math.sin(yaw), camera.position.y, camera.position.z - Math.cos(yaw));
      camera.lookAt(controls.target);
    };
    let warmed: Promise<void> | null = null;
    /** Пока на экране меню, зал рисуется во все стороны: шейдеры, картинки и сетки уходят в видеопамять, и первые шаги идут без рывков */
    const warm = async () => {
      await openDoor();
      const off = () => disposed || !covered;
      if (off()) return;
      await summon();
      if (off()) return;
      hall.arrange(true);
      hall.setInside(true);
      await Promise.race([renderer.compileAsync(hall.scene, camera), wait(5000)]);
      for (const yaw of [Math.PI / 2, Math.PI, -Math.PI / 2, 0]) {
        await wait(60);
        if (off()) return;
        stand(yaw);
        hall.setInside(true);
        hall.follow(camera, controls.target);
        renderer.render(hall.scene, camera);
      }
    };
    let dressing: Promise<void> = Promise.resolve();
    /** Надеть персонажа. Под меню он тоже рисуется заранее */
    const dressUp = (name: Look): Promise<void> => {
      if (wanted === name) return dressing;
      wanted = name;
      return (dressing = avatarOf(name).then(
        async (next) => {
          await prepare(next.root);
          if (disposed || wanted !== name || !before) return next.dispose();
          avatar = next;
          hall.setAvatar(next);
          next.wear(wearRef.current);
          next.pose(0, 0, 0);
          if (covered) {
            hall.setInside(true);
            stand(0);
            hall.moveAvatar({ x: WALK_START.x, z: WALK_START.z - 2 }, floorAt(WALK_START), 0, false);
            hall.follow(camera, controls.target);
            renderer.shadowMap.needsUpdate = true;
            renderer.render(hall.scene, camera);
            next.root.visible = false;
          }
          invalidate();
        },
        () => void (wanted === name && (wanted = null)), // без персонажа прогулка остаётся от первого лица
      ));
    };

    api.current = {
      snap: () =>
        new Promise((done) => {
          if (!walker) return done(null);
          snapping?.(null);
          snapping = done;
          invalidate();
        }),
      pose() {
        if (walker) Object.assign(walker, { yaw: -Math.PI / 2, pitch: 0 });
      },
      hall,
      cam,
      invalidate,
      focusTable,
      reset: () => flyTo(overview(), 800),
      stageView(id) {
        const s = seatById.get(id);
        if (!s) return;
        before ??= pose();
        const p = toWorld(s.x, s.y);
        const pos = new THREE.Vector3(p.x, VENUE.eyeHeight, p.z);
        const focus = new THREE.Vector3(STAGE_FOCUS.x, STAGE_FOCUS.y, STAGE_FOCUS.z);
        // узкому экрану нужен больший вертикальный угол, чтобы сцена поместилась
        measureFrame();
        const fov = size.w / size.h < 0.8 ? 74 : 56;
        flyTo({ pos, target: focus, fov }, 1300, () => {
          seated = id;
          // точка вращения вплотную к глазам: жест поворачивает голову
          controls.target.copy(pos).addScaledVector(focus.sub(pos).normalize(), 0.06);
          applyLimits();
          invalidate();
        });
      },
      wear(mask) {
        avatar?.wear(mask);
        online?.wear(mask);
        invalidate();
      },
      renew: () => online?.renew(),
      errand: (id) => (id ? errands.start(id) : errands.stop()),
      flag(key, value) {
        if (!online?.shared || !online.others.size) return false;
        online.flag(key, value);
        return true;
      },
      cover() {
        covered = true;
        before ??= pose();
        warmed ??= Promise.race([warm(), wait(READY_MS)]).catch(() => {});
      },
      ready: (name) => Promise.race([Promise.all([warmed, dressUp(name)]), wait(READY_MS)]).then(() => {}),
      join(name) {
        role = isNpcId(name) ? name : null;
        if (!online) void prepare(gearSample());
        online ??= joinHall({
          hero: name,
          wear: wearRef.current,
          onCount(n) {
            setTogether(n !== null);
            if (n === null) setServer((serverVersion = 0));
            cb.current.onCompany?.(n === null ? null : [...(online?.others.values() ?? [])].map(({ id, name, nick, hero }) => ({ id, name, nick, hero })));
          },
          onServer: (v) => setServer((serverVersion = v)),
          onAct: meet,
          onDeal,
          onGift: (receipt) => cb.current.claim(receipt),
          onHear: (name, text) => cb.current.hear(name, text),
          onVoice: (name, data) => {
            cb.current.hear(name, "🎙 говорит");
            playVoice(data);
          },
          onLamps: (on) => hall.switches.set(on),
          onWorld: shared.onWorld,
          onChange: () => invalidate(),
        });
        online.setHero(name);
        void dressUp(name);
      },
      voice: (mime, data) => online?.voice(mime, data),
      // зал уже готов под меню, поэтому человек сразу стоит в нём, без пролёта
      walk() {
        void openDoor();
        void summon();
        watch ??= createWatch(hall);
        ready.forEach(openPart);
        hall.arrange(true);
        cb.current.quest.show(); // зал мог загрузиться позже, чем стало известно, что найдено
        errands.enter();
        errandsAt = 0;
        pinChairs((id) => !vacant(id) || walker?.chair?.seat.id === id);
        before ??= pose();
        moved = true;
        endIntro();
        tween = null;
        covered = false;
        resize();
        measureFrame();
        Object.assign(win, goal);
        aim();
        stand(0);
        controls.enabled = false;
        pace.reset();
        walker = { at: { x: WALK_START.x, z: WALK_START.z }, yaw: 0, pitch: -0.08, pace: 0, way: 0, body: 0, boom: 0, spin: { x: 0, y: 0 }, feet: floorAt(WALK_START, WALK_START.feet), up: 0, air: false, dip: 0, low: 0, zoom: BOOM, fov: camera.fov, pray: { on: false, k: 0, free: false, was: 0, knees: false, kneel: 0 }, hug: null, press: null, quake: 0, slip: null, chair: null };
        invalidate();
      },
      leaveStageView() {
        if (!before) return;
        const back = before;
        before = null;
        const hidden = covered; // из меню входа вышли, так и не войдя: лететь неоткуда
        covered = false;
        warmed = null;
        resize();
        measureFrame();
        seated = null;
        if (walker?.chair) hall.pullChair(walker.chair.seat.id, 0);
        walker = null;
        called = null;
        setMeeting((together = false));
        offer(null);
        offerLights(null);
        offerDoor(null);
        offerDesk(false);
        clearTimeout(rare);
        clearTimeout(leading);
        locals.forEach((who) => who.reset());
        localsAt = 0;
        offerTithe(false);
        offerThing(null);
        hall.things.reset();
        cb.current.quest.reset();
        setMet(null);
        showPraying(false);
        showKneeling(false);
        setAsk(null);
        setToast(null);
        setOpened(null);
        lensRef.current = null;
        setLines([]);
        hall.switches.reset(); // места выбирают при полном свете
        roomLights.reset();
        shared.clear();
        cam.reset();
        errands.reset();
        errandsAt = 0;
        seenParts.clear();
        offerJob(null);
        setDriving(false);
        setRiding(false);
        engine(null);
        closeMic();
        resetWalk(); // стулья и двери снова на местах
        hall.stepRooms(1e6);
        hall.arrange(false); // места выбирают за столами
        online?.leave();
        online = null;
        others.clear();
        avatar = wanted = null;
        hall.setAvatar(null);
        applyLimits();
        controls.target.copy(camera.position).add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(4));
        flyTo(back, hidden ? 1 : 1000);
      },
    };

    // --- нажатия ---
    let down: { x: number; y: number; id: number } | null = null;
    let touches = 0;
    const onDown = (e: PointerEvent) => {
      touches++;
      down = touches === 1 && !intro ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null;
    };
    const onUp = (e: PointerEvent) => {
      touches = Math.max(0, touches - 1);
      const d = down;
      down = null;
      if (e.type !== "pointerup" || !d || d.id !== e.pointerId || seated || walker || tween || Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_PX) return;
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
      const [hit] = ray.intersectObjects([hall.seatHits, hall.tableHits], false);
      if (!hit || hit.instanceId === undefined) return;
      const seat = hit.object === hall.seatHits ? SEATS[hit.instanceId] : null;
      const tableNumber = seat?.tableNumber ?? TABLES[hit.instanceId].number;
      if (!seat || camera.position.distanceTo(controls.target) > PICK_DISTANCE) return focusTable(tableNumber);
      cb.current.onSeatTap(seat.id);
    };
    // звук прогулки браузер разрешает только с касания или клавиши
    const waken = () => walker && readySounds();
    window.addEventListener("pointerup", waken, true);
    window.addEventListener("keydown", waken, true);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    controls.addEventListener("change", invalidate);
    controls.addEventListener("start", invalidate);
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    if (area?.current) ro.observe(area.current);

    // Потеря контекста: даём браузеру 3 с на восстановление, затем переходим на 2D
    let lostTimer: ReturnType<typeof setTimeout> | undefined;
    const onLost = (e: Event) => {
      e.preventDefault();
      lostTimer = setTimeout(() => cb.current.onFail("unavailable"), 3000);
    };
    const onRestored = () => {
      clearTimeout(lostTimer);
      invalidate();
    };
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);

    const timeout = new Promise<null>((r) => setTimeout(() => r(null), MODEL_TIMEOUT));
    Promise.race([loadVenue().catch(() => null), timeout]).then((model) => {
      if (disposed) return;
      if (model) {
        hall.useModel(model);
        tiles = model.tiles;
        hall.tithe.dress(tiles.wood);
        hall.reflect(renderer);
        hall.setInside(false);
        // люди догружаются после зала: он открывается без ожидания
        loadGuests().then(
          (g) => {
            if (disposed) return;
            hall.useGuests(g);
            invalidate();
          },
          () => {},
        );
      } else hall.useSimple();
      if (model && church && !moved && cb.current.active) startIntro();
      else {
        setPhase("ready");
        invalidate();
      }
    });

    return () => {
      disposed = true;
      engine(null);
      closeMic();
      online?.leave();
      others.dispose();
      window.removeEventListener("pointerup", waken, true);
      window.removeEventListener("keydown", waken, true);
      locals.forEach((who) => who.dispose());
      cheer.dispose();
      cam.dispose();
      errands.dispose();
      watch?.dispose();
      clearTimeout(rare);
      clearTimeout(leading);
      resetWalk();
      clearTimeout(introTimer);
      api.current = null;
      cancelAnimationFrame(frame);
      clearTimeout(lostTimer);
      clearTimeout(liveTimer);
      ro.disconnect();
      controls.dispose();
      canvas.removeEventListener("webglcontextlost", onLost);
      hall.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, [church, area]);

  useEffect(() => {
    api.current?.hall.setStatuses(statuses, viewSeatId, figures);
    api.current?.invalidate();
  }, [statuses, viewSeatId, figures]);

  useEffect(() => {
    if (active) api.current?.invalidate();
  }, [active]);

  useEffect(() => {
    const seat = focusSeatId ? seatById.get(focusSeatId) : null;
    if (seat) api.current?.focusTable(seat.tableNumber, seat.id);
  }, [focusSeatId]);

  const wasViewing = useRef(false);
  useEffect(() => {
    if (viewSeatId) api.current?.stageView(viewSeatId);
    else if (walking) api.current?.walk();
    else if (lobby) api.current?.cover();
    else if (wasViewing.current) api.current?.leaveStageView();
    wasViewing.current = !!viewSeatId || walking || lobby;
  }, [viewSeatId, walking, lobby]);

  useEffect(() => {
    if (walking && hero) api.current?.join(hero);
  }, [walking, hero]);

  // выбирая внешность, человек перебирает её быстро: грузим ту, на которой он остановился
  useEffect(() => {
    if (!lobby || !hero) return;
    let over = false;
    const t = setTimeout(() => void api.current?.ready(hero).then(() => !over && onPrepared?.(hero)), 250);
    return () => {
      over = true;
      clearTimeout(t);
    };
  }, [lobby, hero, onPrepared]);

  // ник записан в пропуске: сменил ник — нужен новый
  const called = useRef(nick);
  useEffect(() => {
    if (walking && called.current && nick !== called.current) api.current?.renew();
    called.current = nick;
  }, [walking, nick]);

  useEffect(() => {
    if (raceKey) cb.current.quest.startRace();
  }, [raceKey]);
  useEffect(() => {
    if (rushKey) cb.current.quest.startRush();
  }, [rushKey]);

  useEffect(() => {
    api.current?.invalidate();
  }, [ownEyes]);

  useEffect(() => {
    if (resetKey) api.current?.reset();
  }, [resetKey]);

  useEffect(() => {
    if (errand) api.current?.errand(errand.id);
  }, [errand]);

  const step = nextStep(game);
  const [firstStep, setFirstStep] = useState<string | undefined>();
  if (walking ? !firstStep && step : firstStep) setFirstStep(walking ? step!.id : undefined);

  const input = (change: (i: WalkInput) => void) => {
    change(walkInput.current);
    api.current?.invalidate();
  };
  const showCamera = (i: number | null) => {
    setWatching((watchRef.current = i));
    if (i !== null) quest.tried("cams");
    api.current?.invalidate();
  };
  const finder = (yes: boolean) => {
    api.current?.cam.finder(yes);
    api.current?.invalidate();
  };
  const record = () => {
    api.current?.cam.record();
    api.current?.invalidate();
  };
  const photo = (next: Lens | null) => {
    lensRef.current = next;
    if (next) setLens(next);
    setOpened(next && "photo");
    api.current?.invalidate();
  };
  /** выбрано в круге действий */
  const act = (id: ActionId) => {
    setOpened(null);
    if (id === "bag") setOpened("bag");
    else if (id === "photo") photo("self");
    else if (id === "pray") input((i) => (i.pray = true));
    else if (id === "kneel") input((i) => (i.kneel = true));
    else if (id === "hug") input((i) => (i.hug = true));
    else if (id === "propose") input((i) => (i.gift = PROPOSE));
    else if (id.startsWith("give-")) input((i) => (i.gift = ITEMS.find((x) => `give-${x.id}` === id)!.bit));
    else if (id === "salam") {
      if (together) hear("", PHRASES[SALAM], true);
      input((i) => (i.say = SALAM));
    } else void shop.tap(id as ItemId);
  };

  return (
    <>
      <div ref={host} role="img" aria-label="3D-зал" data-phase={phase} className={`absolute inset-0 transition-opacity duration-500 ${phase === "loading" ? "opacity-0" : ""}`} />
      {walking && ownEyes && <Eyelids shut={praying} />}
      {walking && watching !== null && (
        <WatchScreen
          view={watching}
          onView={(i) => showCamera(i)}
          onClose={() => showCamera(null)}
        />
      )}
      {walking && driving && watching === null && !opened && (
        <p className="pointer-events-none absolute inset-x-0 top-[calc(var(--safe-top)+12px)] z-20 mx-auto w-fit rounded-2xl bg-night/70 px-4 py-2 text-ivory portrait:top-[calc(var(--safe-top)+68px)]">
          <span ref={speed} className="font-display text-[30px] font-medium leading-none tabular-nums">
            0
          </span>
          <span className="ml-1.5 text-[13px] text-soft">км/ч</span>
          <span ref={score} className="block text-center text-[14px] font-medium text-gold tabular-nums empty:hidden" />
        </p>
      )}
      {walking && watching === null && (
        <WalkPad
          chair={chairAct}
          lights={lights}
          door={doorAct}
          desk={desk}
          onWatch={() => showCamera(0)}
          praying={praying}
          onActions={() => setOpened("actions")}
          together={together}
          aim={ownEyes && !driving && opened !== "photo" && !meeting && chairAct !== "stand" && !praying}
          chatting={opened === "chat"}
          onChat={(open) => setOpened(open ? "chat" : null)}
          tithe={atBox}
          onTithe={() => setOpened("tithe")}
          voice={
            together && server >= VOICED
              ? {
                  talking,
                  onTalk: (on) => {
                    const m = mic.current;
                    m.held = on;
                    setTalking(on);
                    readySounds();
                    if (!on) {
                      m.stop?.();
                      m.stop = null;
                      return;
                    }
                    talk((mime, data) => {
                      api.current?.voice(mime, data);
                      hear("", "🎙 отправлено", true);
                    }).then(
                      (stop) => (m.held ? (m.stop = stop) : stop()),
                      () => setToast("Микрофон не дали. Разрешите его в настройках телефона"),
                    );
                  },
                }
              : null
          }
          driving={driving}
          riding={riding}
          cabin={cabin}
          onCabin={() => setCabin((v) => !v)}
          film={cam.hand ? { finder: cam.finder, rec: cam.rec, onFinder: finder, onRecord: record } : null}
          thing={job ? { label: job.label, Icon: JOB_ICONS[job.kind] } : thing && { label: quest.label(thing), Icon: quest.icon(thing) }}
          racing={!!quest.race}
          news={game.news.length > 0}
          busy={opened !== null || quest.open || met !== null}
          onInput={input}
        />
      )}
      {walking && together && watching === null && opened !== "chat" && <ChatFeed lines={lines} />}
      {walking && together && opened === "chat" && (
        <ChatPanel
          lines={lines}
          typing={server >= 2}
          onClose={() => setOpened(null)}
          onSay={(what) => {
            hear("", typeof what === "number" ? PHRASES[what] : censor(what), true);
            input((i) => (i.say = what));
          }}
        />
      )}
      {walking && opened === "actions" && (
        <ActionWheel owned={shop.owned} wear={shop.wear} praying={praying} kneeling={kneeling} onClose={() => setOpened(null)} onPick={act} />
      )}
      {walking && cam.finder && watching === null && <Finder cam={cam} />}
      {walking && opened === "photo" && (
        <PhotoMode
          lens={lens}
          onLens={photo}
          take={async () => (await api.current?.snap()) ?? null}
          wanted={!!game.player && !game.done.has("photo")}
          onSent={(s) => s.booth && void quest.did("photo")}
          onClose={() => photo(null)}
        />
      )}
      {walking && opened === "bag" && (
        <BagWindow
          cam={cam}
          owned={shop.owned}
          wear={shop.wear}
          onHand={(yes) => {
            api.current?.cam.hand(yes);
            api.current?.invalidate();
            if (yes) setOpened(null);
          }}
          onReturn={() => {
            api.current?.cam.giveBack();
            api.current?.invalidate();
          }}
          onErase={(id) => api.current?.cam.erase(id)}
          onItem={(id) => void shop.tap(id)}
          onClose={() => setOpened(null)}
        />
      )}
      {walking && ask && (
        <Ask
          name={ask.name}
          item={ask.item}
          onNo={() => {
            setAsk(null);
            if (ask.item) input((i) => (i.reply = { from: ask.from, yes: false }));
          }}
          onYes={() => {
            setAsk(null);
            input((i) => (ask.item ? (i.reply = { from: ask.from, yes: true }) : (i.yes = ask.from)));
          }}
        />
      )}
      {walking && toast && (
        <p role="status" className={`${driving ? "top-[calc(var(--safe-top)+70px)] max-w-64" : "top-[calc(var(--safe-top)+120px)]"} fade pointer-events-none fixed inset-x-6 z-30 mx-auto w-fit rounded-2xl bg-night/85 px-4 py-2 text-center text-[14px] leading-snug text-ivory`}>
          {toast}
        </p>
      )}
      {walking && opened === "tithe" && <TitheSheet onClose={() => setOpened(null)} onPaid={() => input((i) => (i.gave = true))} />}
      {walking && quest.window}
      {walking && met !== null && <PlayerWindow nick={met} onClose={() => setMet(null)} />}
      {walking && quest.race && <RaceBar race={quest.race} onOver={quest.raceOver} />}
      {walking && task && watching === null && !opened && !quest.open && !quest.race && !lights && !game.news.length && <ErrandStrip key={task.id} view={task} compass={compass} onStop={() => api.current?.errand(null)} />}
      {walking && step && !task && !driving && watching === null && !opened && !quest.open && !quest.race && !lights && !game.news.length && chairAct !== "stand" && <Objective key={step.id} title={step.title} hint={step.hint} first={step.id === firstStep ? HINT_MS + 400 : 4200} />}
      {church && phase !== "ready" && (
        <button type="button" aria-label="Пропустить вступление" onClick={() => skip.current()} className={`fixed inset-0 z-40 overflow-hidden bg-night ${phase === "intro" ? "church-out" : ""}`}>
          <Image src="/winter.webp" alt="" width={1620} height={2008} priority unoptimized className="church-in absolute inset-0 h-full w-full object-cover object-[42%_50%]" />
          <Snowfall className="absolute inset-0 h-full w-full" />
          <span className="absolute inset-x-0 bottom-[calc(var(--safe-bottom)+28px)] text-center text-[13px] text-ivory/85">{phase === "loading" ? "Входим в зал…" : ""}</span>
        </button>
      )}
      {!church && phase === "loading" && (
        <div role="status" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 text-[14px] text-soft">
          <span aria-hidden className="h-7 w-7 animate-spin rounded-full border-2 border-ivory/15 border-t-gold" />
          Готовим зал…
        </div>
      )}
    </>
  );
}

/** Молится — глаза закрываются: веки сходятся, и становится темно. Кнопки остаются видны поверх. */
function Eyelids({ shut }: { shut: boolean }) {
  const lid = `absolute inset-x-0 h-[75%] from-black from-70% to-transparent transition-transform ease-in-out motion-reduce:transition-none ${shut ? "delay-500 duration-[1400ms]" : "duration-700"}`;
  return (
    <div aria-hidden data-eyes={shut ? "shut" : "open"} className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className={`${lid} top-0 bg-linear-to-b ${shut ? "" : "-translate-y-full"}`} />
      <div className={`${lid} bottom-0 bg-linear-to-t ${shut ? "" : "translate-y-full"}`} />
    </div>
  );
}
