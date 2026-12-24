"use client";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useState } from "react";
import { VIEWS } from "@/lib/watch";
import { PadButton } from "./walk-pad";

const clock = () => new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Экран наблюдения поверх зала: название камеры, время и переключение. Саму картинку рисует watch.ts */
export function WatchScreen({ view, onView, onClose }: { view: number; onView: (i: number) => void; onClose: () => void }) {
  const [now, setNow] = useState(clock);
  useEffect(() => {
    const t = setInterval(() => setNow(clock()), 1000);
    return () => clearInterval(t);
  }, []);
  const go = (d: number) => onView((view + d + VIEWS.length) % VIEWS.length);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const act = { ArrowLeft: () => go(-1), ArrowRight: () => go(1), Escape: onClose }[e.code];
      if (!act) return;
      e.preventDefault();
      e.stopPropagation();
      act();
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  });
  return (
    <div data-window role="dialog" aria-label="Камеры" className="absolute inset-0 z-20 select-none">
      <div aria-hidden className="cctv pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute inset-x-[calc(var(--safe-left)+20px)] top-[calc(var(--safe-top)+18px)] flex items-start justify-between gap-3 text-ivory [text-shadow:0_1px_3px_#000]">
        <p aria-live="polite" className="text-[17px] font-semibold leading-tight">
          {VIEWS[view].name}
          <span className="block text-[13px] font-normal text-ivory/75">
            Камера {view + 1} из {VIEWS.length}
          </span>
        </p>
        <p className="flex items-center gap-2 text-[15px] tabular-nums">
          <span aria-hidden className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500 motion-reduce:animate-none" />
          <time suppressHydrationWarning>{now}</time>
        </p>
      </div>
      <div className="absolute inset-x-0 bottom-[calc(var(--safe-bottom)+22px)] flex items-center justify-center gap-3">
        <PadButton label="Предыдущая камера" Icon={ChevronLeft} onPress={() => go(-1)} className="h-13 w-13" />
        <PadButton label="Закрыть камеры" text="Закрыть" Icon={X} onPress={onClose} className="h-13 px-5" />
        <PadButton label="Следующая камера" Icon={ChevronRight} onPress={() => go(1)} className="h-13 w-13" />
      </div>
    </div>
  );
}
