"use client";

import { useEffect, useRef, useState } from "react";
import { Armchair, ArrowBigUp, ChevronsDown, ChevronsUp, HandsFolded, Lightbulb, LightbulbOff, MessageCircle, PersonStanding, Smartphone, type LucideIcon } from "lucide-react";
import { LAMPS } from "@/lib/venue";
import { PHRASES } from "@/lib/online/protocol";
import { haptic } from "@/lib/telegram/webapp-client";

/**
 * Что человек просит сделать в прогулке. side и ahead (−1…1) — куда идти, run и low — бежать и красться; остальное
 * копится до ближайшего кадра: поворот головы (px вправо и вниз), приближение камеры (во сколько раз), прыжок, сесть
 * или встать, начать или закончить молитву, сказать фразу (её номер), нажатая кнопка света и нажатие на экран (доли экрана, 0…1): им можно щёлкнуть выключателем.
 */
export type WalkInput = { side: number; ahead: number; run: boolean; low: boolean; lookX: number; lookY: number; zoom: number; jump: boolean; act: boolean; pray: boolean; lamp: number | null; say: number | null; tap: { x: number; y: number } | null };
export const stillInput = (): WalkInput => ({ side: 0, ahead: 0, run: false, low: false, lookX: 0, lookY: 0, zoom: 1, jump: false, act: false, pray: false, lamp: null, say: null, tap: null });
/** Что предложить у стула: сесть, встать или ничего */
export type ChairAct = "sit" | "stand" | null;

/** Горят ли ряды светильников; null — выключатели далеко */
export type LampState = boolean[] | null;

const REACH = 46;
const TAP_PX = 8;
/** Джойстик дотянут до упора вперёд — человек бежит */
const RUN = 1.6;
const KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const HINT_MS = 7000;
type Touch = { kind: "move" | "look"; x: number; y: number; moved: number };

/** Кнопка действия: срабатывает от касания, даже когда другой палец держит джойстик (click в этот момент не приходит) */
function PadButton({ label, Icon, onPress, pressed, className = "", text }: { label: string; Icon?: LucideIcon; onPress: () => void; pressed?: boolean; className?: string; text?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      onPointerDown={(e) => {
        e.stopPropagation();
        onPress();
      }}
      onClick={(e) => e.detail === 0 && onPress()}
      className={`glass glass-live press flex items-center justify-center gap-2 rounded-full text-[14px] font-medium text-ivory ${pressed ? "bg-none! bg-ivory/80! text-night!" : ""} ${className}`}
    >
      {Icon && <Icon aria-hidden size={text ? 18 : 26} />}
      {text}
    </button>
  );
}

/** Управление как в играх от первого лица: джойстик слева, обзор пальцем, кнопки справа; на компьютере — мышь и клавиши. */
export function WalkPad({ onInput, chair, lights, praying, together, aim }: { onInput: (change: (input: WalkInput) => void) => void; chair: ChairAct; lights: LampState; praying: boolean; /** в зале есть связь с другими людьми */ together: boolean; aim: boolean }) {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const touches = useRef(new Map<number, Touch>());
  const sprint = useRef(false);
  /** сколько пикселей прошла мышь с нажатия: оглядеться перетаскиванием — ещё не щелчок */
  const dragged = useRef(0);
  const [low, setLow] = useState(false);
  const [hint, setHint] = useState(true);
  const [talking, setTalking] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const changed = useRef(onInput);
  useEffect(() => {
    changed.current = onInput;
  });

  const send = (part: Partial<WalkInput>) => changed.current((i) => Object.assign(i, part));
  const crouch = (yes: boolean) => {
    setLow(yes);
    send({ low: yes });
  };
  const jump = () => {
    haptic("tap");
    if (low) crouch(false);
    send({ jump: true });
  };
  const act = () => {
    haptic("tap");
    send({ act: true });
  };
  const pray = () => {
    haptic("tap");
    if (low) crouch(false);
    send({ pray: true });
  };
  const lamp = (i: number) => {
    haptic("tap");
    send({ lamp: i });
  };
  const say = (i: number) => {
    haptic("tap");
    setTalking(false);
    setSaid(PHRASES[i]);
    send({ say: i });
  };
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(null), 2500);
    return () => clearTimeout(t);
  }, [said]);
  const keys = useRef({ jump, act, pray, crouch: () => crouch(!low) });
  useEffect(() => {
    keys.current = { jump, act, pray, crouch: () => crouch(!low) };
  });

  useEffect(() => {
    const t = setTimeout(() => setHint(false), HINT_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const held = new Set<string>();
    /** «вперёд» дважды подряд — бег, пока клавиша не отпущена */
    let dash = false;
    let tapped = 0;
    const apply = () => {
      const sum = [...held].reduce(([a, b], k) => [a + (KEYS[k]?.[0] ?? 0), b + (KEYS[k]?.[1] ?? 0)], [0, 0]);
      const n = Math.max(1, Math.hypot(...sum));
      if (sum[1] <= 0) dash = false;
      const run = dash || held.has("ShiftLeft") || held.has("ShiftRight");
      changed.current((i) => Object.assign(i, { side: sum[0] / n, ahead: sum[1] / n, run }));
    };
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const digit = Number(/^Digit([1-3])$/.exec(e.code)?.[1]);
      if (digit) return e.repeat ? undefined : changed.current((i) => Object.assign(i, { lamp: digit - 1 }));
      const once = { Space: "jump", KeyE: "act", KeyF: "pray", KeyC: "crouch" }[e.code] as keyof typeof keys.current | undefined;
      if (!once && !(e.code in KEYS) && !e.code.startsWith("Shift")) return;
      if (!e.code.startsWith("Shift")) e.preventDefault();
      if (e.repeat) return;
      if (once) return keys.current[once]();
      if (KEYS[e.code]?.[1] === 1) {
        if (e.timeStamp - tapped < 300) dash = true;
        tapped = e.timeStamp;
      }
      held.add(e.code);
      apply();
    };
    const up = (e: KeyboardEvent) => held.delete(e.code) && apply();
    const stop = () => {
      held.clear();
      apply();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", stop);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", stop);
      changed.current((i) => Object.assign(i, stillInput()));
    };
  }, []);

  const place = (x: number, y: number) => {
    const far = Math.hypot(x, y) / REACH;
    const running = far > RUN && -y > Math.abs(x);
    if (running !== sprint.current) {
      sprint.current = running;
      base.current!.dataset.run = String(running);
      if (running) haptic("select");
    }
    const n = Math.max(1, far);
    const show = running ? n / 1.35 : n;
    knob.current!.style.transform = `translate(${x / show}px, ${y / show}px)`;
    // небольшая мёртвая зона: палец на джойстике ещё не шаг
    const force = Math.hypot(x, y) < 6 ? 0 : 1;
    send({ side: (x / n / REACH) * force, ahead: (-y / n / REACH) * force, run: running });
  };
  const looks = () => [...touches.current.values()].filter((t) => t.kind === "look");
  const spread = () => {
    const [a, b] = looks();
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (document.pointerLockElement === el) return;
    const r = el.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    const moving = [...touches.current.values()].some((t) => t.kind === "move");
    const kind = e.pointerType !== "mouse" && x < r.width * 0.45 && y > r.height * 0.35 && !moving ? "move" : "look";
    el.setPointerCapture(e.pointerId);
    dragged.current = 0;
    touches.current.set(e.pointerId, { kind, x: e.clientX, y: e.clientY, moved: 0 });
    if (kind === "move") {
      // джойстик появляется под пальцем
      base.current!.style.left = `${x}px`;
      base.current!.style.top = `${y}px`;
      base.current!.style.opacity = "1";
    }
  };
  const onMove = (e: React.PointerEvent) => {
    if (document.pointerLockElement === e.currentTarget) return changed.current((i) => Object.assign(i, { lookX: i.lookX + e.movementX * 0.5, lookY: i.lookY + e.movementY * 0.5 }));
    const t = touches.current.get(e.pointerId);
    if (!t) return;
    if (t.kind === "move") t.moved = Math.max(t.moved, Math.hypot(e.clientX - t.x, e.clientY - t.y));
    if (t.kind === "move") return place(e.clientX - t.x, e.clientY - t.y);
    const [dx, dy, was] = [e.clientX - t.x, e.clientY - t.y, spread()];
    touches.current.set(e.pointerId, { kind: "look", x: e.clientX, y: e.clientY, moved: t.moved + Math.abs(dx) + Math.abs(dy) });
    dragged.current += Math.abs(dx) + Math.abs(dy);
    const now = spread();
    // два пальца — приблизить камеру к персонажу или отдалить, один — оглядеться
    if (was && now) changed.current((i) => Object.assign(i, { zoom: i.zoom * (was / now) }));
    else changed.current((i) => Object.assign(i, { lookX: i.lookX + dx, lookY: i.lookY + dy }));
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const t = touches.current.get(e.pointerId);
    touches.current.delete(e.pointerId);
    if (t && t.moved < TAP_PX && e.type === "pointerup") {
      const r = e.currentTarget.getBoundingClientRect();
      send({ tap: { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height } });
    }
    if (t?.kind !== "move") return;
    place(0, 0);
    base.current!.removeAttribute("style");
  };
  /** Щелчок мышью прячет курсор: дальше голова поворачивается вслед за мышью, Esc возвращает курсор */
  const grab = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || (e.nativeEvent as PointerEvent).pointerType !== "mouse") return;
    if (document.pointerLockElement === e.currentTarget) return chair || lights ? act() : undefined;
    if (dragged.current > 6 || lights) return;
    try {
      void Promise.resolve(e.currentTarget.requestPointerLock?.()).catch(() => {});
    } catch {}
  };

  return (
    <div role="application" aria-label="Прогулка по залу" className="absolute inset-0 z-10 touch-none select-none" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onClick={grab} onWheel={(e) => changed.current((i) => Object.assign(i, { zoom: i.zoom * Math.exp(e.deltaY * 0.001) }))}>
      {aim && (
        <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 opacity-80 mix-blend-difference before:absolute before:inset-x-0 before:top-2 before:h-0.5 before:bg-white after:absolute after:inset-y-0 after:left-2 after:w-0.5 after:bg-white" />
      )}
      <div ref={base} aria-hidden className="group glass glass-live pointer-events-none absolute left-[84px] top-[calc(100%-84px-var(--safe-bottom))] h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-75 transition-opacity duration-300 pointer-fine:hidden">
        <ChevronsUp size={20} className="absolute inset-x-0 top-1.5 mx-auto text-ivory/45 transition-colors group-data-[run=true]:text-ivory" />
        <div ref={knob} className="absolute inset-0 m-auto h-12 w-12 rounded-full bg-ivory/75" />
      </div>
      {lights && (
        <div role="group" aria-label="Свет в зале" className="fade absolute inset-x-0 top-[calc(var(--safe-top)+72px)] mx-auto flex w-fit gap-2">
          {LAMPS.groups.map(({ name }, i) => (
            <PadButton key={name} label={`Свет: ${name.toLowerCase()}`} text={name} Icon={lights[i] ? Lightbulb : LightbulbOff} pressed={lights[i]} onPress={() => lamp(i)} className="h-12 px-3.5" />
          ))}
        </div>
      )}
      <div className="pointer-events-none absolute bottom-[calc(var(--safe-bottom)+22px)] right-4 flex flex-col items-end gap-3 *:pointer-events-auto">
        {chair && <PadButton label={chair === "sit" ? "Сесть на стул" : "Встать"} text={chair === "sit" ? "Сесть" : "Встать"} Icon={chair === "sit" ? Armchair : PersonStanding} onPress={act} className="fade h-12 px-5" />}
        {together && talking && (
          <div role="group" aria-label="Что сказать" className="fade flex max-w-56 flex-wrap justify-end gap-2">
            {PHRASES.map((text, i) => (
              <PadButton key={text} label={`Сказать: ${text}`} text={text} onPress={() => say(i)} className="h-10 px-3.5" />
            ))}
          </div>
        )}
        {together && <PadButton label="Сказать" Icon={MessageCircle} pressed={talking} onPress={() => setTalking(!talking)} className="mr-2 h-13 w-13" />}
        <PadButton label="Помолиться" Icon={HandsFolded} pressed={praying} onPress={pray} className="mr-2 h-13 w-13" />
        <div className="flex items-end gap-3">
          <PadButton label="Пригнуться" Icon={ChevronsDown} pressed={low} onPress={() => crouch(!low)} className="h-13 w-13" />
          <PadButton label="Прыгнуть" Icon={ArrowBigUp} onPress={jump} className="h-17 w-17" />
        </div>
      </div>
      {said && (
        <p role="status" className="fade pointer-events-none absolute inset-x-6 top-[calc(var(--safe-top)+112px)] mx-auto w-fit rounded-2xl bg-night/75 px-4 py-2 text-[13px] text-ivory/85">
          Вы сказали: {said}
        </p>
      )}
      {/* телефон держат вертикально: повёрнутый сразу убирает подсказку */}
      {hint && (
        <div role="note" className="fade pointer-events-none absolute inset-x-8 top-[38%] mx-auto flex w-fit max-w-72 -translate-y-1/2 items-center gap-4 rounded-3xl bg-night/80 px-5 py-4 text-ivory landscape:hidden pointer-fine:hidden">
          <Smartphone aria-hidden size={36} className="tilt shrink-0" />
          <p className="text-[15px] font-medium leading-snug">
            Переверните телефон набок
            <span className="mt-1 block text-[13px] font-normal text-ivory/75">Так видно больше зала. Не поворачивается — снимите блокировку поворота</span>
          </p>
        </div>
      )}
      {!lights && (hint || chair === "stand") && (
        <p className="fade pointer-events-none absolute inset-x-6 top-[calc(var(--safe-top)+68px)] mx-auto w-fit rounded-2xl bg-night/75 px-4 py-2 text-pretty text-center text-[13px] leading-snug text-ivory/85">
          {chair === "stand" ? (
            "Вы просто присели. Место этим не занято"
          ) : (
            <>
              <span className="pointer-fine:hidden">Слева идти, справа смотреть. Джойстик до упора вперёд — бег</span>
              <span className="hidden pointer-fine:inline">Щёлкните, чтобы смотреть мышью. WASD — идти, Shift — бег, пробел — прыжок, C — пригнуться, E — сесть или щёлкнуть выключателем, F — помолиться</span>
            </>
          )}
        </p>
      )}
    </div>
  );
}
