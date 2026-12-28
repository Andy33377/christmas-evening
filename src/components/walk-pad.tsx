"use client";

import { useEffect, useRef, useState } from "react";
import { Armchair, ArrowBigLeft, ArrowBigRight, ArrowBigUp, ArrowUpDown, Mic, CarFront, ChevronsDown, ChevronsUp, Circle, DoorClosed, DoorOpen, Eye, Grab, Grip, HandCoins, HandsFolded, Lightbulb, LightbulbOff, Megaphone, MessageCircle, MonitorPlay, PersonStanding, Smartphone, Square, Video, X, Zap, type LucideIcon } from "lucide-react";
import { haptic } from "@/lib/telegram/webapp-client";

/**
 * Что человек просит сделать в прогулке. side и ahead (−1…1) — куда идти, run и low — бежать и красться; остальное
 * копится до ближайшего кадра: поворот головы (px вправо и вниз), приближение камеры (во сколько раз), прыжок, сесть
 * или встать, начать или закончить молитву (стоя или на коленях), предложить обняться или согласиться, сказать фразу (её номер) или своё сообщение, нажатая кнопка света, звёзды положены в ящик, дотронуться до вещи рядом (use) и нажатие на экран (доли экрана, 0…1): им можно щёлкнуть выключателем.
 */
export type WalkInput = { side: number; ahead: number; /** педаль тормоза в машине */ brake: boolean; run: boolean; low: boolean; lookX: number; lookY: number; zoom: number; jump: boolean; act: boolean; pray: boolean; kneel: boolean; hug: boolean; yes: number | null; /** подарить вещь или сделать предложение */ gift: number | null; /** ответ на подарок */ reply: { from: number; yes: boolean } | null; lamp: number | null; door: boolean; /** захлопнуть дверь с размаху */ slam: boolean; /** взять стул в руки или поставить */ take: boolean; say: number | string | null; gave: boolean; use: boolean; tap: { x: number; y: number } | null };
export const stillInput = (): WalkInput => ({ side: 0, ahead: 0, brake: false, run: false, low: false, lookX: 0, lookY: 0, zoom: 1, jump: false, act: false, pray: false, kneel: false, hug: false, yes: null, gift: null, reply: null, lamp: null, door: false, slam: false, take: false, say: null, gave: false, use: false, tap: null });
/** Что предложить у стула: сесть (и взять его в руки, если он не прибит), встать, поднять упавший, поставить или ничего */
export type ChairAct = "sit" | "bench" | "stand" | "put" | null;
/** Дверь перед человеком: что с ней можно сделать */
export type DoorAct = "open" | "close" | null;

/** Клавиши выключателя, у которого стоит человек: что гасят и горит ли; null — выключатели далеко */
export type LampState = { name: string; on: boolean }[] | null;

const REACH = 46;
const TAP_PX = 8;
/** Джойстик дотянут до упора вперёд — человек бежит */
const RUN = 1.6;
const KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
export const HINT_MS = 7000;
type Touch = { kind: "move" | "look"; x: number; y: number; moved: number };

/** Кнопка действия: срабатывает от касания, даже когда другой палец держит джойстик (click в этот момент не приходит) */
export function PadButton({ label, Icon, onPress, pressed, className = "", text }: { label: string; Icon?: LucideIcon; onPress: () => void; pressed?: boolean; className?: string; text?: string }) {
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

/** Педаль или стрелка руля: действует, пока палец на ней */
function HoldButton({ label, onHold, className, children }: { label: string; onHold: (on: boolean) => void; className: string; children: React.ReactNode }) {
  const [on, setOn] = useState(false);
  const hold = (yes: boolean) => {
    setOn(yes);
    onHold(yes);
  };
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        haptic("select");
        hold(true);
      }}
      onPointerUp={() => hold(false)}
      onPointerCancel={() => hold(false)}
      onLostPointerCapture={() => hold(false)}
      onContextMenu={(e) => e.preventDefault()}
      className={`glass glass-live pointer-events-auto flex touch-none select-none flex-col items-center justify-center gap-1 text-[13px] font-medium text-ivory ${on ? "scale-95 bg-none! bg-ivory/80! text-night!" : ""} ${className}`}
    >
      {children}
    </button>
  );
}

/** За рулём: слева руль стрелками, справа педали. Сцепления нет */
function DriveControls({ send }: { send: (part: Partial<WalkInput>) => void }) {
  const held = useRef({ left: false, right: false, gas: false, brake: false });
  /** передача: газ везёт назад */
  const [back, setBack] = useState(false);
  const gear = useRef(false);
  const set = (key: "left" | "right" | "gas" | "brake", on: boolean) => {
    const h = held.current;
    h[key] = on;
    send({ side: Number(h.right) - Number(h.left), ahead: h.gas && !h.brake ? (gear.current ? -1 : 1) : 0, brake: h.brake });
  };
  // вышли из машины с нажатой педалью — отпускаем
  const out = useRef(send);
  useEffect(() => () => out.current({ side: 0, ahead: 0, brake: false }), []);
  const shift = () => {
    haptic("select");
    gear.current = !gear.current;
    setBack(gear.current);
    set("gas", held.current.gas);
  };
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(var(--safe-bottom)+22px)] flex items-end justify-between pl-[calc(var(--safe-left)+16px)] pr-[calc(var(--safe-right)+16px)] short:bottom-[calc(var(--safe-bottom)+8px)]">
      <div className="flex flex-col items-start gap-3">
        <PadButton label={back ? "Задняя передача включена" : "Включить заднюю передачу"} text={back ? "Назад" : "Вперёд"} Icon={ArrowUpDown} pressed={back} onPress={shift} className="pointer-events-auto h-12 px-4" />
      <div className="flex gap-3">
        <HoldButton label="Руль влево" onHold={(on) => set("left", on)} className="h-20 w-20 rounded-full">
          <ArrowBigLeft aria-hidden size={36} />
        </HoldButton>
        <HoldButton label="Руль вправо" onHold={(on) => set("right", on)} className="h-20 w-20 rounded-full">
          <ArrowBigRight aria-hidden size={36} />
        </HoldButton>
      </div>
      </div>
      <div className="flex items-end gap-3">
        <HoldButton label="Тормоз" onHold={(on) => set("brake", on)} className="h-20 w-20 rounded-2xl">
          <ChevronsDown aria-hidden size={26} />
          Тормоз
        </HoldButton>
        <HoldButton label="Газ" onHold={(on) => set("gas", on)} className="h-28 w-20 rounded-2xl">
          <ChevronsUp aria-hidden size={30} />
          Газ
        </HoldButton>
      </div>
    </div>
  );
}

/** Управление как в играх от первого лица: джойстик слева, обзор пальцем, кнопки справа; на компьютере — мышь и клавиши. */
export function WalkPad({ onInput, chair, door, desk, onWatch, lights, praying, together, chatting, onChat, onActions, tithe, onTithe, thing, racing, news, busy, aim, voice = null, driving = false, riding = false, cabin = false, onCabin, film = null }: { /** камера студии в руке: finder — смотрит в неё, rec — идёт запись */ film?: { finder: boolean; rec: boolean; onFinder: (yes: boolean) => void; onRecord: () => void } | null; /** рация: talking — идёт запись; null — сервер не умеет голос */ voice?: { talking: boolean; onTalk: (on: boolean) => void } | null; /** за рулём: вместо прыжка — сигнал, вместо остального — выйти */ driving?: boolean; /** сидит рядом с водителем: без педалей и руля */ riding?: boolean; /** вид из салона */ cabin?: boolean; onCabin?: () => void; onInput: (change: (input: WalkInput) => void) => void; chair: ChairAct; door: DoorAct; /** сидит за компьютером с камерами */ desk: boolean; onWatch: () => void; lights: LampState; praying: boolean; /** открыть круг действий */ onActions: () => void; /** в зале есть связь с другими людьми */ together: boolean; chatting: boolean; onChat: (open: boolean) => void; /** рядом ящик для десятины */ tithe: boolean; onTithe: () => void; /** вещь рядом: что с ней можно сделать */ thing: { label: string; Icon: LucideIcon } | null; /** идёт игра на время: сверху её часы */ racing: boolean; /** там же видна награда: подсказка подождёт */ news: boolean; /** открыто окно чата или десятины: кнопки под ним спрятаны */ busy: boolean; aim: boolean }) {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const touches = useRef(new Map<number, Touch>());
  const sprint = useRef(false);
  /** сколько пикселей прошла мышь с нажатия: оглядеться перетаскиванием — ещё не щелчок */
  const dragged = useRef(0);
  const [low, setLow] = useState(false);
  const [hint, setHint] = useState(true);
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
  const swing = () => send({ door: true });
  const slam = () => door === "close" && send({ slam: true });
  const take = () => {
    haptic("tap");
    send({ take: true });
  };
  const lamp = (i: number) => {
    haptic("tap");
    send({ lamp: i });
  };
  /** курсор нужен, чтобы печатать и нажимать кнопки окна */
  const openWindow = (open: () => void) => {
    haptic("tap");
    if (document.pointerLockElement) document.exitPointerLock();
    open();
  };
  const chat = () => together && openWindow(() => onChat(!chatting));
  const give = () => openWindow(onTithe);
  const watch = () => openWindow(onWatch);
  const actions = () => !driving && openWindow(onActions);
  const touch = () => {
    haptic("tap");
    send({ use: true });
  };
  /** вещь важнее свободного стула, но сидя или со стулом в руках до неё не дотянуться */
  const near = chair === "stand" || chair === "put" ? null : thing;
  const interact = () => (film?.finder ? film.onRecord() : desk ? watch() : near ? touch() : tithe && !chair ? give() : act());
  const lens = () => film?.onFinder(!film.finder);
  const keys = useRef({ jump, act: interact, pray, chat, actions, slam, take, lens, crouch: () => crouch(!low) });
  useEffect(() => {
    keys.current = { jump, act: interact, pray, chat, actions, slam, take, lens, crouch: () => crouch(!low) };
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
      if (e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
      const digit = Number(/^Digit([1-3])$/.exec(e.code)?.[1]);
      if (digit) return e.repeat ? undefined : changed.current((i) => Object.assign(i, { lamp: digit - 1 }));
      const once = { Space: "jump", KeyE: "act", KeyF: "pray", KeyT: "chat", KeyQ: "actions", KeyR: "slam", KeyG: "take", KeyC: "crouch", KeyV: "lens" }[e.code] as keyof typeof keys.current | undefined;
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
    const kind = !driving && e.pointerType !== "mouse" && x < r.width * 0.45 && y > r.height * 0.35 && !moving ? "move" : "look";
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
    if (busy) return; // кнопка окна исчезла под курсором, и щелчок достался залу: мышь нужна окну
    if (e.target !== e.currentTarget || (e.nativeEvent as PointerEvent).pointerType !== "mouse") return;
    if (document.pointerLockElement === e.currentTarget) return film?.finder || chair || door || lights || tithe || near ? interact() : send({ tap: { x: 0.5, y: 0.5 } });
    if (dragged.current > 6 || lights || door || tithe || near) return;
    try {
      void Promise.resolve(e.currentTarget.requestPointerLock?.()).catch(() => {});
    } catch {}
  };

  const quiet = busy ? "invisible" : "";

  return (
    <div role="application" aria-label="Прогулка по залу" className="absolute inset-0 z-10 touch-none select-none" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onClick={grab} onWheel={(e) => changed.current((i) => Object.assign(i, { zoom: i.zoom * Math.exp(e.deltaY * 0.001) }))}>
      {aim && (
        <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 opacity-80 mix-blend-difference before:absolute before:inset-x-0 before:top-2 before:h-0.5 before:bg-white after:absolute after:inset-y-0 after:left-2 after:w-0.5 after:bg-white" />
      )}
      <div ref={base} aria-hidden className={`group glass glass-live pointer-events-none absolute left-[calc(var(--safe-left)+84px)] top-[calc(100%-84px-var(--safe-bottom))] h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-75 transition-opacity duration-300 pointer-fine:hidden ${driving ? "hidden" : ""} ${quiet}`}>
        <ChevronsUp size={20} className="absolute inset-x-0 top-1.5 mx-auto text-ivory/45 transition-colors group-data-[run=true]:text-ivory" />
        <div ref={knob} className="absolute inset-0 m-auto h-12 w-12 rounded-full bg-ivory/75" />
      </div>
      {driving && !riding && !busy && <DriveControls send={send} />}
      {lights && !busy && !racing && (
        <div role="group" aria-label="Свет" className="fade absolute inset-x-0 top-[calc(var(--safe-top)+72px)] mx-auto flex w-fit max-w-[calc(100%-24px)] flex-wrap justify-center gap-2">
          {lights.map(({ name, on }, i) => (
            <PadButton key={name} label={`Свет: ${name.toLowerCase()}`} text={name} Icon={on ? Lightbulb : LightbulbOff} pressed={on} onPress={() => lamp(i)} className="h-12 px-3.5" />
          ))}
        </div>
      )}
      {/* кнопки стоят два на два: столбиком они не помещаются, когда телефон набок */}
      <div className={`pointer-events-none absolute bottom-[calc(var(--safe-bottom)+22px)] short:bottom-[calc(var(--safe-bottom)+8px)] right-[calc(var(--safe-right)+16px)] flex flex-col items-end gap-3 *:pointer-events-auto ${driving ? "mb-32 short:mb-31" : ""} ${quiet}`}>
        {film && !film.finder && !driving && !near && chair !== "stand" && chair !== "put" && <PadButton label="Снимать" text="Снимать" Icon={Video} onPress={() => film.onFinder(true)} className="fade h-12 px-5" />}
        {driving && (
          <div className="flex gap-2">
            <PadButton label={cabin ? "Вид сзади машины" : "Вид из салона"} text="Вид" Icon={Eye} pressed={cabin} onPress={() => onCabin?.()} className="fade h-12 px-4" />
            <PadButton label="Выйти из машины" text="Выйти" Icon={CarFront} onPress={act} className="fade h-12 px-5" />
          </div>
        )}
        {near && <PadButton label={near.label} text={near.label} Icon={near.Icon} onPress={touch} className="fade h-12 px-5" />}
        {door && chair !== "stand" && chair !== "put" && (
          <div className="flex gap-2">
            {door === "close" && <PadButton label="Хлопнуть дверью" text="Хлопнуть" Icon={Zap} onPress={slam} className="fade h-12 px-4" />}
            <PadButton label={door === "close" ? "Закрыть дверь" : "Открыть дверь"} text={door === "close" ? "Закрыть" : "Открыть"} Icon={door === "close" ? DoorClosed : DoorOpen} onPress={swing} className="fade h-12 px-5" />
          </div>
        )}
        {desk && <PadButton label="Смотреть камеры" text="Камеры" Icon={MonitorPlay} onPress={watch} className="fade h-12 px-5" />}
        {chair && !near && (
          <div className="flex gap-2">
            {chair === "sit" && <PadButton label="Взять стул" text="Взять" Icon={Grab} onPress={take} className="fade h-12 px-4" />}
            {chair === "put" ? (
              <PadButton label="Поставить стул" text="Поставить" Icon={Armchair} onPress={take} className="fade h-12 px-5" />
            ) : (
              <PadButton label={chair === "stand" ? "Встать" : "Сесть на стул"} text={chair === "stand" ? "Встать" : "Сесть"} Icon={chair === "stand" ? PersonStanding : Armchair} onPress={act} className="fade h-12 px-5" />
            )}
          </div>
        )}
        {tithe && !chair && !near && <PadButton label="Положить десятину" text="Десятина" Icon={HandCoins} onPress={give} className="fade h-12 px-5" />}
        {praying && <PadButton label="Закончить молитву" text="Аминь" Icon={HandsFolded} onPress={pray} className="fade h-12 px-5" />}
        {film?.finder ? (
          <div className="flex items-center gap-3">
            <PadButton label="Убрать камеру от глаз" Icon={X} onPress={() => film.onFinder(false)} className="h-13 w-13" />
            <button
              type="button"
              aria-label={film.rec ? "Остановить запись" : "Начать запись"}
              aria-pressed={film.rec}
              onPointerDown={(e) => {
                e.stopPropagation();
                film.onRecord();
              }}
              onClick={(e) => e.detail === 0 && film.onRecord()}
              className="press grid h-20 w-20 place-items-center rounded-full border-4 border-ivory bg-night/40"
            >
              {film.rec ? <Square aria-hidden size={30} className="fill-red-500 text-red-500" /> : <Circle aria-hidden size={56} className="fill-red-500 text-red-500" />}
            </button>
          </div>
        ) : (
        <div className="flex gap-3">
          {voice && (
            <HoldButton label="Говорить: держите кнопку" onHold={voice.onTalk} className="h-17 w-17 self-end rounded-full portrait:fixed portrait:right-[calc(var(--safe-right)+16px)] portrait:top-[calc(var(--safe-top)+128px)] portrait:h-13 portrait:w-13">
              <Mic aria-hidden size={26} />
            </HoldButton>
          )}
        <div className="grid grid-cols-2 place-items-center gap-3">
          {together && <PadButton label="Чат" Icon={MessageCircle} pressed={chatting} onPress={chat} className="h-13 w-13" />}
          {driving ? (
            <PadButton label="Посигналить" Icon={Megaphone} onPress={jump} className="col-start-2 h-17 w-17" />
          ) : (
            <>
              <PadButton label="Действия" Icon={Grip} onPress={actions} className="col-start-2 h-13 w-13" />
              <PadButton label="Пригнуться" Icon={ChevronsDown} pressed={low} onPress={() => crouch(!low)} className="h-13 w-13" />
              <PadButton label="Прыгнуть" Icon={ArrowBigUp} onPress={jump} className="h-17 w-17" />
            </>
          )}
        </div>
        </div>
        )}
      </div>
      {/* телефон держат вертикально: повёрнутый сразу убирает подсказку */}
      {hint && !busy && !racing && (
        <div role="note" className="fade pointer-events-none absolute inset-x-8 top-[38%] mx-auto flex w-fit max-w-72 -translate-y-1/2 items-center gap-4 rounded-3xl bg-night/80 px-5 py-4 text-ivory landscape:hidden pointer-fine:hidden">
          <Smartphone aria-hidden size={36} className="tilt shrink-0" />
          <p className="text-[15px] font-medium leading-snug">
            Переверните телефон набок
            <span className="mt-1 block text-[13px] font-normal text-ivory/75">Так видно больше зала. Не поворачивается — снимите блокировку поворота</span>
          </p>
        </div>
      )}
      {!lights && !busy && !racing && !news && (hint || chair === "stand") && (
        <p className="fade pointer-events-none absolute inset-x-6 top-[calc(var(--safe-top)+68px)] mx-auto w-fit rounded-2xl bg-night/75 px-4 py-2 text-pretty text-center text-[13px] leading-snug text-ivory/85">
          {chair === "stand" ? (
            "Вы просто присели. Место этим не занято"
          ) : (
            <>
              <span className="pointer-fine:hidden">{driving ? "Стрелки — руль, справа газ и тормоз. Задний ход — кнопка «Вперёд»" : "Слева идти, справа смотреть. Джойстик до упора вперёд — бег"}</span>
              <span className="hidden pointer-fine:inline">Щёлкните, чтобы смотреть мышью. WASD — идти, Shift — бег, пробел — прыжок, C — пригнуться, E — сесть, открыть дверь или щёлкнуть выключателем или взять вещь, R — хлопнуть дверью, G — взять или поставить стул, F — помолиться, Q — действия, T — чат</span>
            </>
          )}
        </p>
      )}
    </div>
  );
}
