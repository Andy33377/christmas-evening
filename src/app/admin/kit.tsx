"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, X, type LucideIcon } from "lucide-react";
import { usePolling } from "@/lib/use-polling";
import type { getAdminOverview } from "@/lib/booking/admin";
import { api, Unauthorized } from "./api";

export type Overview = Awaited<ReturnType<typeof getAdminOverview>> & { role: "VIEWER" | "ADMIN" | "SUPERADMIN" };
export type SectionId = "overview" | "guests" | "seating" | "friend" | "comms" | "game" | "announcements" | "export" | "settings";

type Ctx = {
  overview: Overview;
  /** Выполнить действие и показать результат. true — получилось. */
  run: (fn: () => Promise<unknown>, ok: string | ((r: never) => string)) => Promise<boolean>;
  busy: boolean;
  go: (s: SectionId) => void;
  logout: () => void;
  refresh: () => void;
};
export const AdminContext = createContext<Ctx>(null!);
export const useAdmin = () => useContext(AdminContext);

export function useData<T>(path: string, interval = 15_000) {
  const { logout } = useAdmin();
  const load = useCallback(
    () =>
      api<T>(path).catch((e) => {
        if (e instanceof Unauthorized) logout();
        throw e;
      }),
    [path, logout],
  );
  return usePolling(load, interval);
}

export function Card({ title, hint, action, children }: { title?: string; hint?: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <section className="rounded-[26px] bg-surface p-4 sm:p-5">
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {title && <h2 className="mr-auto text-[19px] font-bold tracking-[-0.01em]">{title}</h2>}
          {action}
        </div>
      )}
      {hint && <p className="-mt-1 mb-3 max-w-prose text-pretty text-[14px] leading-relaxed text-soft">{hint}</p>}
      {children}
    </section>
  );
}

/** Группа строк, как в «Настройках» iOS: подпись сверху, пояснение снизу. */
export function Group({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      {title && <h2 className="mb-2 px-4 text-[13px] font-medium text-soft">{title}</h2>}
      <div className="divide-y divide-line overflow-hidden rounded-[26px] bg-surface">{children}</div>
      {hint && <p className="mt-2 px-4 text-pretty text-[13px] leading-snug text-soft">{hint}</p>}
    </section>
  );
}

export function IconTile({ Icon, tone = "emerald" }: { Icon: LucideIcon; tone?: "emerald" | "gold" | "danger" }) {
  const cls = { emerald: "bg-emerald text-gold-light", gold: "bg-gold text-night", danger: "bg-danger/20 text-[#f3b4b4]" }[tone];
  return (
    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${cls}`}>
      <Icon size={18} aria-hidden />
    </span>
  );
}

/** Строка группы. Без onClick — просто строка со значением справа. */
export function Line({ Icon, tone, title, text, value, onClick, chevron, active, children }: { Icon?: LucideIcon; tone?: "emerald" | "gold" | "danger"; title: string; text?: string; value?: ReactNode; onClick?: () => void; chevron?: boolean; active?: boolean; children?: ReactNode }) {
  const body = (
    <>
      {Icon && <IconTile Icon={Icon} tone={tone} />}
      <span className="min-w-0 flex-1">
        <span className="block text-[16px]">{title}</span>
        {text && <span className="block text-pretty text-[13px] leading-snug text-soft">{text}</span>}
      </span>
      {value !== undefined && <span className="shrink-0 text-[15px] tabular-nums text-soft">{value}</span>}
      {children}
      {chevron && <ChevronRight size={17} aria-hidden className="shrink-0 text-muted" />}
    </>
  );
  const cls = `flex min-h-13 w-full items-center gap-3 px-4 py-2.5 text-left ${active ? "bg-ivory/8" : ""}`;
  return onClick ? (
    <button type="button" onClick={onClick} aria-current={active ? "page" : undefined} className={`${cls} transition-colors active:bg-ivory/8`}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** Переключатель iOS. */
export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  const { busy } = useAdmin();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={busy}
      onClick={() => onChange(!on)}
      className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors duration-300 ${on ? "bg-[#5f9a77]" : "bg-ivory/16"}`}
    >
      <span aria-hidden className={`absolute left-0.5 top-0.5 h-[27px] w-[27px] rounded-full bg-white shadow-[0_2px_6px_rgb(0_0_0/0.35)] transition-transform duration-300 ease-ios ${on ? "translate-x-5" : ""}`} />
    </button>
  );
}

/**
 * Затемнение и панель поверх страницы: лист снизу или меню слева. Закрывается нажатием мимо, Escape и крестиком.
 * children получают close, чтобы закрыть панель с анимацией.
 */
export function Overlay({ side, label, onClose, children }: { side: "bottom" | "left"; label: string; onClose: () => void; children: (close: () => void) => ReactNode }) {
  const [closing, setClosing] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    panel.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => e.key === "Escape" && setClosing(true);
    addEventListener("keydown", key);
    document.documentElement.style.overflow = "hidden";
    return () => {
      removeEventListener("keydown", key);
      document.documentElement.style.overflow = "";
      back?.focus({ preventScroll: true });
    };
  }, []);
  const close = () => setClosing(true);
  const state = closing ? { "data-closing": "" } : {};
  return createPortal(
    <div className={`fixed inset-0 z-40 flex ${side === "bottom" ? "items-end justify-center sm:items-center sm:p-6" : ""}`}>
      <div {...state} aria-hidden onClick={close} className="fade absolute inset-0 bg-black/55 backdrop-blur-[3px]" />
      <div
        {...state}
        ref={panel}
        role="dialog"
        aria-modal
        aria-label={label}
        tabIndex={-1}
        onAnimationEnd={(e) => closing && e.target === e.currentTarget && onClose()}
        className={
          side === "bottom"
            ? "slide-up relative flex max-h-[88dvh] w-full flex-col rounded-t-[32px] bg-[#1b251f] shadow-[0_-12px_40px_rgb(0_0_0/0.45),inset_0_0.5px_0_rgb(255_255_255/0.16)] outline-none sm:max-w-xl sm:rounded-[32px]"
            : "glass slide-side relative m-2 flex w-[min(320px,calc(100vw-64px))] flex-col overflow-hidden rounded-[32px] outline-none"
        }
      >
        {children(close)}
      </div>
    </div>,
    document.body,
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Overlay side="bottom" label={title} onClose={onClose}>
      {(close) => (
        <>
          <span aria-hidden className="mx-auto mt-2 h-1.25 w-9 shrink-0 rounded-full bg-ivory/25 sm:hidden" />
          <div className="flex items-center gap-3 px-5 pb-3 pt-3 sm:pt-5">
            <h2 className="mr-auto min-w-0 text-[22px] font-bold leading-tight tracking-[-0.015em]">{title}</h2>
            <button type="button" aria-label="Закрыть" onClick={close} className="press flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ivory/10 text-soft">
              <X size={18} aria-hidden />
            </button>
          </div>
          <div className="space-y-4 overflow-y-auto overscroll-contain px-5 pb-[calc(var(--safe-bottom)+16px)]">{children}</div>
        </>
      )}
    </Overlay>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "main" | "plain" | "danger" };
const KIND = { main: "bg-gold text-night font-semibold", plain: "bg-ivory/9 text-ivory font-medium", danger: "bg-danger/15 text-[#f3b4b4] font-medium" };
export const btnClass = (kind: keyof typeof KIND = "plain") =>
  `press inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-[15px] disabled:opacity-40 ${KIND[kind]}`;

/** Кнопки блокируются на время любого действия — двойное нажатие ничего не повторит. */
export function Btn({ kind, disabled, className = "", ...p }: BtnProps) {
  const { busy } = useAdmin();
  return <button type="button" {...p} disabled={busy || disabled} className={`${btnClass(kind)} ${className}`} />;
}

const FIELD = "w-full min-w-0 rounded-[14px] border border-transparent bg-ivory/7 px-3.5 text-[16px] text-ivory placeholder:text-muted outline-none focus:border-gold/60";
export const Input = ({ className = "", ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${FIELD} h-11 ${className}`} />;
export const Select = ({ className = "", ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`${FIELD} h-11 ${className}`} />;
export const Textarea = ({ className = "", ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={`${FIELD} py-2.5 leading-relaxed ${className}`} />;

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] text-soft">{label}</span>
      {children}
    </label>
  );
}

/** Показатели одной строкой: число крупно, подпись под ним. */
export function Stats({ items }: { items: { label: string; value: number | string }[] }) {
  return (
    <dl className="grid divide-x divide-line rounded-[26px] bg-surface py-3.5" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((i) => (
        <div key={i.label} className="flex flex-col-reverse items-center gap-0.5 px-1 text-center">
          <dt className="text-[12px] text-soft">{i.label}</dt>
          <dd className="text-[24px] font-bold leading-tight tracking-[-0.02em] tabular-nums">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  const { busy } = useAdmin();
  const index = options.findIndex((o) => o.id === value);
  return (
    <div role="group" aria-label={label} className="relative grid min-w-0 flex-1 rounded-full bg-ivory/8 p-0.75" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      <span aria-hidden className="absolute inset-y-0.75 left-0.75 rounded-full bg-ivory/18 shadow-[0_2px_8px_rgb(0_0_0/0.25)] transition-transform duration-400 ease-ios" style={{ width: `calc((100% - 6px) / ${options.length})`, transform: `translateX(${index * 100}%)` }} />
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          disabled={busy}
          onClick={() => value !== o.id && onChange(o.id)}
          className={`relative h-9 whitespace-nowrap rounded-full px-2 text-[14px] font-medium transition-colors ${value === o.id ? "text-ivory" : "text-soft"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const Loading = ({ offline }: { offline?: boolean }) => <p className="py-16 text-center text-soft">{offline ? "Нет соединения. Пробуем снова…" : "Загрузка…"}</p>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="py-6 text-center text-[14px] text-soft">{children}</p>;
