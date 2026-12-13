import type { BookingState } from "@/generated/prisma/enums";

export const STATE_LABEL: Record<BookingState, string> = {
  WAITING: "Ожидание",
  OPEN: "Открыто",
  CLOSED: "Закрыто",
};

const STATE_STYLE: Record<BookingState, string> = {
  WAITING: "bg-stone-100 text-stone-600 ring-stone-200",
  OPEN: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  CLOSED: "bg-red-50 text-red-700 ring-red-200",
};

export function StateBadge({ state }: { state: BookingState }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium ring-1 ${STATE_STYLE[state]}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {STATE_LABEL[state]}
    </span>
  );
}
