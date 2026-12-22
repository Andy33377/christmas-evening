import { Armchair, Gift, House, type LucideIcon } from "lucide-react";
import { haptic } from "@/lib/telegram/webapp-client";

export type Tab = "home" | "seating" | "friend";
const TABS: TabItem<Tab>[] = [
  { id: "home", label: "Главная", Icon: House },
  { id: "seating", label: "Рассадка", Icon: Armchair },
  { id: "friend", label: "Тайный друг", Icon: Gift },
];

export type TabItem<T extends string> = { id: T; label: string; Icon: LucideIcon };

/**
 * Плавающая стеклянная капсула внизу экрана. tab может не входить в items: тогда ничего не подсвечено.
 * live — под капсулой живое 3D; hidden — капсула уехала вниз, экран целиком отдан залу.
 */
export function TabBar<T extends string>({ items, tab, onChange, dot, live, hidden }: { items: readonly TabItem<T>[]; tab: string; onChange: (t: T) => void; dot?: T | null; live?: boolean; hidden?: boolean }) {
  const index = items.findIndex((t) => t.id === tab);
  const wide = items.length > 3;
  return (
    <nav
      aria-label="Разделы"
      inert={hidden}
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center pb-(--safe-bottom) transition-[translate,opacity] duration-500 ease-ios ${wide ? "px-3" : "px-5"} ${hidden ? "translate-y-full opacity-0" : ""}`}
    >
      {/* содержимое мягко гаснет под капсулой и не спорит с подписями */}
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-[calc(var(--tabbar)+4px)] bg-linear-to-t from-night via-night/80 to-transparent" />
      <div
        className={`glass ${live ? "glass-live" : ""} pointer-events-auto relative grid w-full rounded-full p-1 ${wide ? "max-w-[520px]" : "max-w-[380px]"}`}
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        <span
          aria-hidden
          className={`absolute inset-y-1 left-1 rounded-full bg-ivory/12 shadow-[inset_0_0.5px_0_rgb(255_255_255/0.25)] transition-[transform,opacity] duration-500 ease-spring ${index < 0 ? "opacity-0" : ""}`}
          style={{ width: `calc((100% - 8px) / ${items.length})`, transform: `translateX(${Math.max(0, index) * 100}%)` }}
        />
        {items.map(({ id, label, Icon }) => (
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
            <span className={`whitespace-nowrap font-medium ${wide ? "text-[10px] sm:text-[11px]" : "text-[11px]"}`}>{label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}

export const GlassTabBar = (p: { tab: Tab; onChange: (t: Tab) => void; dot?: Tab | null; live?: boolean; hidden?: boolean }) => <TabBar items={TABS} {...p} />;
