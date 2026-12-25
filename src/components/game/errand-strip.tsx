import type { RefObject } from "react";
import { ArrowUp, X } from "lucide-react";
import type { ErrandView } from "../errand-scene";

/** Поручение, которое человек выполняет: что делать сейчас, стрелка к месту и сколько до него. Стрелку крутит сцена */
export function ErrandStrip({ view, compass, onStop }: { view: ErrandView; compass: RefObject<HTMLSpanElement | null>; onStop: () => void }) {
  return (
    <div role="group" aria-label={`Поручение: ${view.title}`} className="fade pointer-events-none fixed left-[calc(var(--safe-left)+16px)] right-[calc(var(--safe-right)+16px)] top-[calc(var(--safe-top)+64px)] z-10 mx-auto flex max-w-sm items-center gap-3 rounded-2xl bg-night/80 py-2 pl-3 pr-1 text-ivory short:mx-0 short:max-w-xs">
      <span ref={compass} style={{ visibility: "hidden" }} className="flex w-13 shrink-0 flex-col items-center gap-0.5 text-center text-[12px] leading-tight tabular-nums text-ivory/85">
        <ArrowUp aria-hidden size={24} strokeWidth={2.4} className="rotate-(--turn) text-gold-light" />
        <span />
      </span>
      <p aria-live="polite" className="min-w-0 flex-1 text-[14px] leading-snug">
        {view.text}
        {view.total > 1 && <span className="whitespace-nowrap tabular-nums text-ivory/70"> · {view.total - view.left} из {view.total}</span>}
      </p>
      <button type="button" aria-label="Отложить поручение" onClick={onStop} className="press pointer-events-auto grid h-11 w-11 shrink-0 place-items-center rounded-full text-ivory/75">
        <X size={18} aria-hidden />
      </button>
    </div>
  );
}
