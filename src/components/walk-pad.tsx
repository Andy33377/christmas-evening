"use client";

import { useEffect, useRef } from "react";

/** Что человек просит сделать в прогулке: идти (−1…1 вбок и вперёд) и повернуть голову (накопленный сдвиг, px) */
export type WalkInput = { side: number; ahead: number; run: boolean; lookX: number; lookY: number };
export const stillInput = (): WalkInput => ({ side: 0, ahead: 0, run: false, lookX: 0, lookY: 0 });

const REACH = 46;
const KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

/** Управление прогулкой: джойстик слева, обзор пальцем справа; на компьютере — мышь и WASD или стрелки. */
export function WalkPad({ onInput }: { onInput: (change: (input: WalkInput) => void) => void }) {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const touches = useRef(new Map<number, { kind: "move" | "look"; x: number; y: number }>());
  const changed = useRef(onInput);
  useEffect(() => {
    changed.current = onInput;
  });

  useEffect(() => {
    const held = new Set<string>();
    const apply = () => {
      const sum = [...held].reduce(([a, b], k) => [a + (KEYS[k]?.[0] ?? 0), b + (KEYS[k]?.[1] ?? 0)], [0, 0]);
      const n = Math.max(1, Math.hypot(...sum));
      const run = held.has("ShiftLeft") || held.has("ShiftRight");
      changed.current((i) => Object.assign(i, { side: sum[0] / n, ahead: sum[1] / n, run }));
    };
    const down = (e: KeyboardEvent) => {
      if (!(e.code in KEYS) && !e.code.startsWith("Shift")) return;
      if (e.code in KEYS) e.preventDefault();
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
    const n = Math.max(1, Math.hypot(x, y) / REACH);
    knob.current!.style.transform = `translate(${x / n}px, ${y / n}px)`;
    // небольшая мёртвая зона: палец на джойстике ещё не шаг
    const force = Math.hypot(x, y) < 6 ? 0 : 1;
    changed.current((i) => Object.assign(i, { side: (x / n / REACH) * force, ahead: (-y / n / REACH) * force }));
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    const moving = [...touches.current.values()].some((t) => t.kind === "move");
    const kind = e.pointerType !== "mouse" && x < r.width * 0.45 && !moving ? "move" : "look";
    e.currentTarget.setPointerCapture(e.pointerId);
    touches.current.set(e.pointerId, { kind, x: e.clientX, y: e.clientY });
    if (kind === "move") {
      // джойстик появляется под пальцем
      base.current!.style.left = `${x}px`;
      base.current!.style.top = `${y}px`;
      base.current!.style.opacity = "1";
    }
  };
  const onMove = (e: React.PointerEvent) => {
    const t = touches.current.get(e.pointerId);
    if (!t) return;
    if (t.kind === "move") return place(e.clientX - t.x, e.clientY - t.y);
    const [dx, dy] = [e.clientX - t.x, e.clientY - t.y];
    touches.current.set(e.pointerId, { kind: "look", x: e.clientX, y: e.clientY });
    changed.current((i) => Object.assign(i, { lookX: i.lookX + dx, lookY: i.lookY + dy }));
  };
  const onUp = (e: React.PointerEvent) => {
    const t = touches.current.get(e.pointerId);
    touches.current.delete(e.pointerId);
    if (t?.kind !== "move") return;
    place(0, 0);
    base.current!.removeAttribute("style");
  };

  return (
    <div role="application" aria-label="Прогулка по залу" className="absolute inset-0 z-10 touch-none select-none" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      <div ref={base} aria-hidden className="glass glass-live pointer-events-none absolute left-[84px] top-[calc(100%-84px-var(--safe-bottom))] h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-70 transition-opacity duration-300">
        <div ref={knob} className="absolute inset-0 m-auto h-11 w-11 rounded-full bg-ivory/70" />
      </div>
    </div>
  );
}
