"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { SEATS, TABLES } from "@/lib/hall-layout";
import { seatById, STAGE_FOCUS, toWorld, VENUE } from "@/lib/venue";
import { createHallScene } from "./hall-scene";
import type { SeatVisual } from "./seat-map";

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
};

type Pose = { pos: THREE.Vector3; target: THREE.Vector3; fov: number };
type Api = { focusTable: (n: number, seatId?: string) => void; stageView: (id: string) => void; leaveStageView: () => void; reset: () => void; invalidate: () => void; hall: ReturnType<typeof createHallScene> };

const TAP_PX = 8;
/** Дальше этого расстояния стулья мелкие: нажатие сначала приближает стол */
const PICK_DISTANCE = 11;

export default function Hall3D({ statuses, onSeatTap, focusSeatId, viewSeatId, resetKey, active, onFail, forced }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const cb = useRef({ onSeatTap, onFail, forced, active });
  useEffect(() => {
    cb.current = { onSeatTap, onFail, forced, active };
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
      const dist = THREE.MathUtils.clamp(25.5 / Math.max(camera.aspect, 0.35) ** 0.9, 21, 46);
      // на высоком экране смотрим круче сверху, чтобы зал занимал больше места
      const dir = new THREE.Vector3(0, camera.aspect < 0.8 ? 1.7 : 1.1, 0.85).normalize();
      const target = new THREE.Vector3(0, 0, camera.aspect < 1 ? 0.4 : 0);
      return { pos: target.clone().addScaledVector(dir, dist), target, fov: 42 };
    };

    let seated: string | null = null;
    let before: Pose | null = null;
    const applyLimits = () => {
      const s = !!seated;
      controls.minDistance = s ? 0 : 3.2;
      controls.maxDistance = s ? Infinity : 50;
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
      if (tween) {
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
      } else if (median > 110 && !cb.current.forced) cb.current.onFail("slow");
    };

    const flyTo = (to: Pose, ms = 900, done?: () => void) => {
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
      const dist = THREE.MathUtils.clamp(5.4 / camera.aspect ** 0.8, 5.4, 9);
      // сохраняем текущий разворот камеры, чтобы человек не терял ориентацию
      const yaw = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z);
      const dir = new THREE.Vector3(Math.sin(yaw) * 0.62, 0.9, Math.cos(yaw) * 0.62).normalize();
      flyTo({ pos: target.clone().addScaledVector(dir, dist), target, fov: 42 }, 750);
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
      down = touches === 1 ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null;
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

    // Вступление — один раз за сеанс; любое касание его прерывает
    try {
      if (!reduced && !sessionStorage.getItem("hallIntro")) {
        sessionStorage.setItem("hallIntro", "1");
        const to = overview();
        camera.position.copy(to.pos).multiplyScalar(1.35).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.7);
        flyTo(to, 1700);
        canvas.addEventListener(
          "pointerdown",
          () => {
            if (tween?.ms === 1700) tween.start = -1e9;
          },
          { once: true },
        );
      }
    } catch {}
    invalidate();

    return () => {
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

  return <div ref={host} role="img" aria-label="3D-зал" className="h-full w-full" />;
}
