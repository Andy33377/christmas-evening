import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { BookingState } from "@/generated/prisma/enums";

export const STATE_LABEL: Record<BookingState, string> = { WAITING: "Ожидание", OPEN: "Открыто", CLOSED: "Закрыто" };

export type Tone = "neutral" | "good" | "gold" | "bad";
const TONE: Record<Tone, string> = {
  neutral: "bg-ivory/8 text-soft",
  good: "bg-emerald/60 text-[#bfe0cb]",
  gold: "bg-gold/15 text-gold-light",
  bad: "bg-danger/15 text-[#f0a5a5]",
};

export function StatusBadge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 font-sans text-[12px] font-medium tracking-normal ${TONE[tone]}`}>{children}</span>;
}

export function StateBadge({ state }: { state: BookingState }) {
  return <StatusBadge tone={state === "OPEN" ? "good" : state === "CLOSED" ? "bad" : "neutral"}>{STATE_LABEL[state]}</StatusBadge>;
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement>;

export function PrimaryButton({ className = "", ...p }: BtnProps) {
  return (
    <button
      type="button"
      {...p}
      className={`press h-12 w-full rounded-2xl bg-linear-to-b from-gold-light to-gold px-5 text-[16px] font-semibold text-night shadow-[inset_0_0.5px_0_rgb(255_255_255/0.6)] disabled:opacity-40 ${className}`}
    />
  );
}

export function SecondaryButton({ className = "", ...p }: BtnProps) {
  return (
    <button
      type="button"
      {...p}
      className={`press inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-ivory/8 px-5 text-[15px] font-medium text-ivory disabled:opacity-40 ${className}`}
    />
  );
}

/** Кнопка поверх 3D. Без размытия фона: размывать живую картинку каждый кадр телефону слишком дорого. */
export function GlassButton({ className = "", ...p }: BtnProps) {
  return (
    <button
      type="button"
      {...p}
      className={`glass glass-live press inline-flex h-11 items-center justify-center gap-2 rounded-full px-4 text-[14px] font-medium text-ivory disabled:opacity-40 ${className}`}
    />
  );
}

export function Notice({ children, tone }: { children: ReactNode; tone?: "error" | "warn" | "info" }) {
  const cls = tone === "error" ? "bg-danger/15 text-[#f3b4b4]" : tone === "warn" ? "bg-gold/12 text-gold-light" : tone === "info" ? "bg-raised text-ivory" : "bg-surface text-soft";
  return (
    <p role={tone === "error" ? "alert" : undefined} className={`fade rounded-2xl px-4 py-3 text-pretty text-center text-[14px] leading-snug ${cls}`}>
      {children}
    </p>
  );
}

/** Полноэкранное состояние: загрузка, ошибка, нет доступа */
export function Centered({ title, text, busy, action }: { title: string; text?: string; busy?: boolean; action?: ReactNode }) {
  return (
    <main className="flex h-dvh flex-col items-center justify-center gap-2 px-8 text-center">
      {busy && <span aria-hidden className="mb-3 h-7 w-7 animate-spin rounded-full border-2 border-ivory/15 border-t-gold" />}
      <h1 className="font-display text-[22px] font-medium">{title}</h1>
      {text && <p className="max-w-xs text-[14px] leading-relaxed text-soft">{text}</p>}
      {action}
    </main>
  );
}
