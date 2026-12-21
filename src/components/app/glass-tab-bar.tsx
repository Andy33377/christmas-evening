import { Armchair, Gift, House } from "lucide-react";
import { haptic } from "@/lib/telegram/webapp-client";

export type Tab = "home" | "seating" | "friend";
const TABS = [
  { id: "home", label: "Главная", Icon: House },
  { id: "seating", label: "Рассадка", Icon: Armchair },
  { id: "friend", label: "Тайный друг", Icon: Gift },
] as const;

export function GlassTabBar({ tab, onChange, dot }: { tab: Tab; onChange: (t: Tab) => void; dot?: Tab | null }) {
  const index = TABS.findIndex((t) => t.id === tab);
  return (
    <nav aria-label="Разделы" className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-5 pb-(--safe-bottom)">
      {/* содержимое мягко гаснет под капсулой и не спорит с подписями */}
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-[calc(var(--tabbar)+4px)] bg-linear-to-t from-night via-night/80 to-transparent" />
      <div className="glass pointer-events-auto relative grid w-full max-w-[380px] grid-cols-3 rounded-full p-1">
        <span
          aria-hidden
          className="absolute inset-y-1 left-1 w-[calc((100%-8px)/3)] rounded-full bg-ivory/12 shadow-[inset_0_0.5px_0_rgb(255_255_255/0.25)] transition-transform duration-500 ease-spring"
          style={{ transform: `translateX(${index * 100}%)` }}
        />
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? "page" : undefined}
            onClick={() => {
              if (tab === id) return;
              haptic("select");
              onChange(id);
            }}
            className={`press relative flex h-13 flex-col items-center justify-center gap-0.5 rounded-full transition-colors duration-300 ${tab === id ? "text-gold-light" : "text-soft"}`}
          >
            <span className="relative">
              <Icon size={21} strokeWidth={tab === id ? 2.1 : 1.8} aria-hidden />
              {dot === id && <span className="absolute -right-1.5 -top-0.5 h-2 w-2 rounded-full bg-gold" aria-label="Есть новое" />}
            </span>
            <span className="text-[11px] font-medium">{label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
