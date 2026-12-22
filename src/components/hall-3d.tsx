"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { HALL, SEATS, TABLES } from "@/lib/hall-layout";
import { seatById, STAGE_FOCUS, toWorld, VENUE } from "@/lib/venue";
import { Snowfall } from "./app/winter";
import { createHallScene, skyDome } from "./hall-scene";
import type { SeatVisual } from "./seat-map";
import { loadExterior, loadVenue, type Exterior } from "./venue-model";

type Props = {
  statuses: Record<string, SeatVisual>;
  onSeatTap: (id: string) => void;
  /** место, к которому подвести камеру */
  focusSeatId?: string | null;
  /** показать вид на сцену с этого места */
  viewSeatId?: string | null;
  /** увеличение числа возвращает исходный вид */
  resetKey: number;
  active: boolean;
  /** WebGL недоступен, потерян или устройство не справляется */
  onFail: (reason: "unavailable" | "slow") => void;
  /** не отключать 3D из-за низкой скорости: человек включил его сам */
  forced: boolean;
  /** показать вступление (снаружи → зал), если человек его ещё не видел */
  intro?: boolean;
};

type Pose = { pos: THREE.Vector3; target: THREE.Vector3; fov: number };
type Api = { focusTable: (n: number, seatId?: string) => void; stageView: (id: string) => void; leaveStageView: () => void; reset: () => void; invalidate: () => void; hall: ReturnType<typeof createHallScene> };

const TAP_PX = 8;
/** Дальше этого расстояния стулья мелкие: нажатие сначала приближает стол */
const PICK_DISTANCE = 11;
/** Дольше ждать модель зала нельзя: человек пришёл выбрать место */
const MODEL_TIMEOUT = 9000;
const INTRO_KEY = "venueIntro";
const INTRO_MS = 5200;
const NIGHT = new THREE.Color(0x101713);
const DUSK = new THREE.Color(0x5f5f7a);

const smooth = (from: number, to: number, x: number) => THREE.MathUtils.smoothstep(x, from, to);
const introSeen = () => {
  try {
    return !!localStorage.getItem(INTRO_KEY);
  } catch {
    return true;
  }
};

export default function Hall3D({ statuses, onSeatTap, focusSeatId, viewSeatId, resetKey, active, onFail, forced, intro: withIntro = false }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const [phase, setPhase] = useState<"loading" | "intro" | "ready">("loading");
  const cb = useRef({ onSeatTap, onFail, forced, active, withIntro });
  useEffect(() => {
    cb.current = { onSeatTap, onFail, forced, active, withIntro };
  });

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      cb.current.onFail("unavailable");
      return;
    }
    const hall = createHallScene();
    const canvas = renderer.domElement;
    canvas.className = "block h-full w-full touch-none";
    el.appendChild(canvas);
    renderer.localClippingEnabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 140);
    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.screenSpacePanning = false;
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

    /** Обзор: подбираем расстояние, чтобы зал поместился по ширине узкого экрана */
    const overview = (): Pose => {
      // на высоком экране смотрим круче сверху, чтобы зал занимал больше места
      const dir = new THREE.Vector3(0, THREE.MathUtils.clamp(2.2 / camera.aspect, 1.15, 2.7), 0.95).normalize();
      const target = new THREE.Vector3(0, 0, 0.35);
      const probe = new THREE.PerspectiveCamera(34, camera.aspect, 0.1, 200);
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
    let before: Pose | null = null;
    const applyLimits = () => {
      const s = !!seated;
      controls.minDistance = s ? 0 : 3.2;
      controls.maxDistance = s ? Infinity : 70;
      controls.minPolarAngle = s ? Math.PI * 0.3 : 0.12;
      controls.maxPolarAngle = s ? Math.PI * 0.7 : 1.38;
      controls.enableZoom = controls.enablePan = !s;
      controls.rotateSpeed = s ? -0.35 : 0.75; // сидя «осматриваемся», а не вращаем зал
    };

    // --- отрисовка по требованию ---
    let frame = 0;
    let tween: { from: Pose; to: Pose; start: number; ms: number; done?: () => void } | null = null;
    let last = 0;
    const slow: number[] = [];
    const render = (now: number) => {
      frame = 0;
      let more = false;
      if (intro) {
        introFrame(Math.min(1, (now - intro.start) / INTRO_MS));
        more = true;
      } else if (tween) {
        const k = Math.min(1, (now - tween.start) / tween.ms);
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
      } else {
        more = controls.update();
        if (!seated) {
          controls.target.x = THREE.MathUtils.clamp(controls.target.x, -8, 8);
          controls.target.z = THREE.MathUtils.clamp(controls.target.z, -7, 7);
          controls.target.y = 0;
        }
      }
      hall.setInside(camera.position.y < VENUE.wallHeight - 0.05 && !intro);
      renderer.render(hall.scene, camera);
      if (more) {
        if (last) measure(now - last);
        last = now;
        invalidate();
      } else last = 0;
    };
    const invalidate = () => {
      if (!frame && cb.current.active) frame = requestAnimationFrame(render);
    };

    // --- вступление: вечер у ворот → крыша поднимается → зал. Один раз на устройстве, пропускается нажатием ---
    let intro: { start: number; ext: Exterior; sky: ReturnType<typeof skyDome>; path: THREE.CatmullRomCurve3; look: THREE.CatmullRomCurve3; end: Pose } | null = null;
    let disposed = false;
    const startIntro = (ext: Exterior) => {
      const end = overview();
      const narrow = camera.aspect < 0.8;
      const from = narrow ? new THREE.Vector3(-24, 2.6, -36) : new THREE.Vector3(-20.5, 2.6, -27);
      intro = {
        ext,
        sky: skyDome(),
        end,
        start: performance.now(),
        path: new THREE.CatmullRomCurve3([from, from.clone().add(new THREE.Vector3(2.5, 1.2, 5)), new THREE.Vector3(-21, 13, -6), new THREE.Vector3(-13, 21, 11), end.pos]),
        look: new THREE.CatmullRomCurve3([new THREE.Vector3(-3.6, 4, 0), new THREE.Vector3(-3.6, 3.4, 0.5), new THREE.Vector3(-1.5, 1.2, 0), new THREE.Vector3(-0.5, 0.4, 0.2), end.target]),
      };
      controls.enabled = false;
      hall.scene.add(ext.root, intro.sky);
      introFrame(0);
      setPhase("intro");
    };
    const introFrame = (k: number) => {
      if (!intro) return;
      const { ext, sky, path, look } = intro;
      const e = k * k * (3 - 2 * k);
      path.getPoint(e, camera.position);
      look.getPoint(e, controls.target);
      camera.lookAt(controls.target);
      const roof = 1 - smooth(0.4, 0.62, k);
      const walls = 1 - smooth(0.5, 0.7, k);
      ext.roof.position.y = roofY(ext) + (1 - roof) * 2.4;
      for (const m of ext.materials) {
        const o = m === ext.roofMaterial ? roof : walls;
        m.transparent = o < 1 || m instanceof THREE.PointsMaterial;
        m.opacity = o;
        m.visible = o > 0.004;
      }
      const night = smooth(0.35, 0.85, k);
      sky.material.opacity = 1 - night;
      sky.position.copy(camera.position).setY(0);
      camera.fov = THREE.MathUtils.lerp(42, intro.end.fov, e);
      camera.updateProjectionMatrix();
      (hall.scene.background as THREE.Color).lerpColors(DUSK, NIGHT, night);
      const fog = hall.scene.fog as THREE.Fog;
      fog.color.copy(hall.scene.background as THREE.Color);
      fog.near = THREE.MathUtils.lerp(44, 60, night);
      fog.far = THREE.MathUtils.lerp(95, 120, night);
      if (k >= 1) endIntro();
    };
    const roofBase = new WeakMap<THREE.Object3D, number>();
    const roofY = (ext: Exterior) => {
      if (!roofBase.has(ext.roof)) roofBase.set(ext.roof, ext.roof.position.y);
      return roofBase.get(ext.roof)!;
    };
    const endIntro = () => {
      if (!intro) return;
      const { ext, sky, end } = intro;
      intro = null;
      hall.scene.remove(ext.root, sky);
      sky.geometry.dispose();
      sky.material.dispose();
      sky.traverse((o) => {
        if (!(o instanceof THREE.Points)) return;
        o.geometry.dispose();
        o.material.dispose();
      });
      ext.root.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
      for (const m of ext.materials) {
        m.map?.dispose();
        m.dispose();
      }
      (hall.scene.background as THREE.Color).copy(NIGHT);
      const fog = hall.scene.fog as THREE.Fog;
      fog.color.copy(NIGHT);
      fog.near = 60;
      fog.far = 120;
      camera.position.copy(end.pos);
      controls.target.copy(end.target);
      camera.fov = end.fov;
      camera.updateProjectionMatrix();
      controls.enabled = true;
      slow.length = 0;
      setPhase("ready");
      invalidate();
    };

    /** Сначала снижаем чёткость; если и так медленно — предлагаем 2D */
    const measure = (ms: number) => {
      if (ms > 1000) return; // вкладка была в фоне
      slow.push(ms);
      if (slow.length < 24) return;
      const median = [...slow].sort((a, b) => a - b)[12];
      slow.length = 0;
      if (median > 34 && dpr > 1) {
        dpr = 1;
        resize();
      } else if (median > 110 && !cb.current.forced && !intro) cb.current.onFail("slow");
    };

    let moved = false;
    const flyTo = (to: Pose, ms = 900, done?: () => void) => {
      moved = true;
      endIntro();
      controls.enabled = false;
      const from = { pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov };
      tween = { from, to, start: performance.now(), ms: reduced ? 1 : ms, done };
      invalidate();
    };

    const resize = () => {
      const { width, height } = el.getBoundingClientRect();
      if (!width || !height) return;
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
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
      const dist = THREE.MathUtils.clamp(6.1 / camera.aspect ** 0.8, 6.1, 10);
      // сохраняем текущий разворот камеры, чтобы человек не терял ориентацию
      const yaw = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
      const dir = new THREE.Vector3(Math.sin(yaw) * 0.62, 0.9, Math.cos(yaw) * 0.62).normalize();
      flyTo({ pos: target.clone().addScaledVector(dir, dist), target, fov: 36 }, 750);
    };

    api.current = {
      hall,
      invalidate,
      focusTable,
      reset: () => flyTo(overview(), 800),
      stageView(id) {
        const s = seatById.get(id);
        if (!s) return;
        before ??= { pos: camera.position.clone(), target: controls.target.clone(), fov: camera.fov };
        const p = toWorld(s.x, s.y);
        const pos = new THREE.Vector3(p.x, VENUE.eyeHeight, p.z);
        const focus = new THREE.Vector3(STAGE_FOCUS.x, STAGE_FOCUS.y, STAGE_FOCUS.z);
        // узкому экрану нужен больший вертикальный угол, чтобы сцена поместилась
        const fov = camera.aspect < 0.8 ? 74 : 56;
        flyTo({ pos, target: focus, fov }, 1300, () => {
          seated = id;
          // точка вращения вплотную к глазам: жест поворачивает голову
          controls.target.copy(pos).addScaledVector(focus.sub(pos).normalize(), 0.06);
          applyLimits();
          invalidate();
        });
      },
      leaveStageView() {
        if (!before) return;
        const back = before;
        before = null;
        seated = null;
        applyLimits();
        controls.target.copy(camera.position).add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(4));
        flyTo(back, 1000);
      },
    };

    // --- нажатия ---
    const ray = new THREE.Raycaster();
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
      if (e.type !== "pointerup" || !d || d.id !== e.pointerId || seated || tween || Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_PX) return;
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), camera);
      const [hit] = ray.intersectObjects([hall.seatHits, hall.tableHits], false);
      if (!hit || hit.instanceId === undefined) return;
      const seat = hit.object === hall.seatHits ? SEATS[hit.instanceId] : null;
      const tableNumber = seat?.tableNumber ?? TABLES[hit.instanceId].number;
      if (!seat || camera.position.distanceTo(controls.target) > PICK_DISTANCE) return focusTable(tableNumber);
      cb.current.onSeatTap(seat.id);
    };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    controls.addEventListener("change", invalidate);
    controls.addEventListener("start", invalidate);
    const ro = new ResizeObserver(resize);
    ro.observe(el);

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

    const skip = () => endIntro();
    canvas.addEventListener("pointerdown", skip);

    // Модель грузится один раз; вид снаружи — только тем, кто ещё не видел вступление
    const wantIntro = cb.current.withIntro && !reduced && !introSeen();
    const timeout = new Promise<null>((r) => setTimeout(() => r(null), MODEL_TIMEOUT));
    const venue = loadVenue().catch(() => null);
    const outside = wantIntro ? loadExterior().catch(() => null) : Promise.resolve(null);
    Promise.all([Promise.race([venue, timeout]), Promise.race([outside, timeout])]).then(([model, ext]) => {
      if (disposed) return;
      if (model) hall.useModel(model);
      else hall.useSimple();
      if (model && ext && !moved && cb.current.active) {
        try {
          localStorage.setItem(INTRO_KEY, "1");
        } catch {}
        startIntro(ext);
      } else setPhase("ready");
      invalidate();
    });

    return () => {
      disposed = true;
      endIntro();
      api.current = null;
      cancelAnimationFrame(frame);
      clearTimeout(lostTimer);
      ro.disconnect();
      controls.dispose();
      canvas.removeEventListener("webglcontextlost", onLost);
      hall.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, []);

  useEffect(() => {
    api.current?.hall.setStatuses(statuses, viewSeatId);
    api.current?.invalidate();
  }, [statuses, viewSeatId]);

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
    else if (wasViewing.current) api.current?.leaveStageView();
    wasViewing.current = !!viewSeatId;
  }, [viewSeatId]);

  useEffect(() => {
    if (resetKey) api.current?.reset();
  }, [resetKey]);

  return (
    <>
      <div ref={host} role="img" aria-label="3D-зал" data-phase={phase} className={`h-full w-full transition-opacity duration-500 ${phase === "loading" ? "opacity-0" : ""}`} />
      {phase === "loading" && (
        <div role="status" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 text-[14px] text-soft">
          <span aria-hidden className="h-7 w-7 animate-spin rounded-full border-2 border-ivory/15 border-t-gold" />
          Готовим зал…
        </div>
      )}
      {phase === "intro" && <Snowfall className="absolute inset-0 h-full w-full" />}
      {phase === "intro" && <p className="pointer-events-none absolute inset-x-0 bottom-5 text-center text-[13px] text-ivory/80">Нажмите, чтобы пропустить</p>}
    </>
  );
}
