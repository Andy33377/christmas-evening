"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

/** На прогулке мышь может быть захвачена залом: в окне нужен курсор */
export function useFreeCursor() {
  useEffect(() => {
    const free = () => {
      if (document.pointerLockElement) document.exitPointerLock();
    };
    free();
    document.addEventListener("pointerlockchange", free);
    return () => document.removeEventListener("pointerlockchange", free);
  }, []);
}

/** Окно поверх прогулки: непрозрачное, с прокруткой внутри, закрывается крестиком, Escape и нажатием мимо */
export function GameWindow({ label, title, onClose, children, wide = false, footer }: { label: string; title: string; onClose: () => void; children: ReactNode; wide?: boolean; /** всегда виден под прокруткой */ footer?: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  useFreeCursor();
  return (
    <div className="fade fixed inset-0 z-30 grid place-items-center bg-night/55 pt-[calc(var(--safe-top)+8px)] pr-[calc(var(--safe-right)+12px)] pb-[calc(var(--safe-bottom)+8px)] pl-[calc(var(--safe-left)+12px)]" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section
        ref={box}
        role="dialog"
        aria-modal
        aria-label={label}
        data-window
        tabIndex={-1}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") onClose();
        }}
        className={`flex max-h-[calc(100dvh-var(--safe-top)-var(--safe-bottom)-16px)] w-full flex-col overflow-hidden rounded-3xl bg-night text-ivory outline-none ${wide ? "max-w-2xl" : "max-w-md"}`}
      >
        <header className="flex items-center justify-between gap-3 px-4 pb-2 pt-3">
          <h2 className="font-display text-[20px] font-medium leading-tight">{title}</h2>
          <button type="button" aria-label="Закрыть" onClick={onClose} className="press grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-ivory/8">
            <X size={20} aria-hidden />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
        {footer && <div className="px-4 pb-4 pt-1">{footer}</div>}
      </section>
    </div>
  );
}
