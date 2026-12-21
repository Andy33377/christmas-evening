"use client";

import { createContext, useCallback, useContext, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { usePolling } from "@/lib/use-polling";
import type { getAdminOverview } from "@/lib/booking/admin";
import { api, Unauthorized } from "./api";

export type Overview = Awaited<ReturnType<typeof getAdminOverview>> & { role: "ADMIN" | "SUPERADMIN" | null };
export type SectionId = "overview" | "guests" | "seating" | "friend" | "comms" | "announcements" | "export" | "settings";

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
    <section className="rounded-3xl bg-surface p-4 sm:p-5">
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {title && <h2 className="mr-auto text-[17px] font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {hint && <p className="-mt-1 mb-3 max-w-prose text-[14px] leading-relaxed text-soft">{hint}</p>}
      {children}
    </section>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "main" | "plain" | "danger" };
const KIND = { main: "bg-gold text-night font-semibold", plain: "bg-ivory/8 text-ivory font-medium", danger: "bg-danger/15 text-[#f3b4b4] font-medium" };
export const btnClass = (kind: keyof typeof KIND = "plain") =>
  `press inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-[14px] disabled:opacity-40 ${KIND[kind]}`;

/** Кнопки блокируются на время любого действия — двойное нажатие ничего не повторит. */
export function Btn({ kind, disabled, className = "", ...p }: BtnProps) {
  const { busy } = useAdmin();
  return <button type="button" {...p} disabled={busy || disabled} className={`${btnClass(kind)} ${className}`} />;
}

const FIELD = "w-full min-w-0 rounded-xl border border-line bg-night-2 px-3 text-[15px] text-ivory placeholder:text-muted outline-none focus:border-gold/60";
export const Input = ({ className = "", ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={`${FIELD} h-10 ${className}`} />;
export const Select = ({ className = "", ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={`${FIELD} h-10 ${className}`} />;
export const Textarea = ({ className = "", ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={`${FIELD} py-2.5 leading-relaxed ${className}`} />;

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] text-soft">{label}</span>
      {children}
    </label>
  );
}

export function Stat({ label, value, sub, onClick }: { label: string; value: number | string; sub?: string; onClick?: () => void }) {
  const body = (
    <>
      <p className="text-[13px] text-soft">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      {sub && <p className="mt-0.5 text-[12px] text-soft">{sub}</p>}
    </>
  );
  const cls = "rounded-2xl bg-surface px-4 py-3 text-left";
  return onClick ? <button type="button" onClick={onClick} className={`press ${cls}`}>{body}</button> : <div className={cls}>{body}</div>;
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  const { busy } = useAdmin();
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-xl bg-night-2 p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={value === o.id}
          disabled={busy}
          onClick={() => value !== o.id && onChange(o.id)}
          className={`h-8 shrink-0 rounded-lg px-3 text-[13px] font-medium ${value === o.id ? "bg-ivory/14 text-ivory" : "text-soft"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const Loading = ({ offline }: { offline?: boolean }) => <p className="py-16 text-center text-soft">{offline ? "Нет соединения. Пробуем снова…" : "Загрузка…"}</p>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="py-6 text-center text-[14px] text-soft">{children}</p>;
