"use client";

import { ArrowDownToLine, Flower2, Gem, Hand, HandsFolded, HeartHandshake, Sparkles, Star, X, type LucideIcon } from "lucide-react";
import { ITEMS, type ItemId } from "@/lib/shop/items";
import { haptic } from "@/lib/telegram/webapp-client";

export type ActionId = "pray" | "kneel" | "salam" | "hug" | ItemId;

const ICONS: Record<ItemId, LucideIcon> = { ring: Gem, bouquet: Flower2, sparkler: Sparkles };

/** Круг действий поверх зала: по кругу — что можно сделать, в середине — закрыть */
export function ActionWheel({ owned, wear, praying, kneeling, onPick, onClose }: { owned: number; wear: number; praying: boolean; kneeling: boolean; onPick: (id: ActionId) => void; onClose: () => void }) {
  const all: { id: ActionId; label: string; Icon: LucideIcon; on?: boolean; price?: number }[] = [
    { id: "pray", label: "Помолиться", Icon: HandsFolded, on: praying && !kneeling },
    { id: "kneel", label: "На колени", Icon: ArrowDownToLine, on: kneeling },
    { id: "salam", label: "Салам", Icon: Hand },
    { id: "hug", label: "Обнять", Icon: HeartHandshake },
    ...ITEMS.map((i) => ({ id: i.id, label: i.short, Icon: ICONS[i.id], on: !!(wear & i.bit), price: owned & i.bit ? undefined : i.stars })),
  ];
  return (
    <div
      role="dialog"
      aria-label="Действия"
      data-window
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      // круг стоит в середине того, что ниже шапки Telegram, и на низком экране становится меньше
      className="fade fixed inset-0 z-30 bg-night/55 [--cy:calc(50%+var(--safe-top)/2)] [--r:min(132px,35.5vw,(100dvh-var(--safe-top))/2-40px)] [--s:min(76px,var(--r)*0.67)]"
    >
      <button type="button" aria-label="Закрыть действия" onClick={onClose} className="press absolute left-1/2 top-(--cy) grid h-13 w-13 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-night text-ivory">
        <X size={22} aria-hidden />
      </button>
      {all.map(({ id, label, Icon, on, price }, i) => {
        const a = (i / all.length) * Math.PI * 2 - Math.PI / 2;
        return (
          <button
            key={id}
            type="button"
            aria-label={price ? `${label}: купить за ${price} звёзд` : label}
            aria-pressed={on}
            onClick={() => {
              haptic("tap");
              onPick(id);
            }}
            style={{ left: `calc(50% + var(--r) * ${Math.cos(a).toFixed(3)})`, top: `calc(var(--cy) + var(--r) * ${Math.sin(a).toFixed(3)})` }}
            className={`press absolute flex h-(--s) w-(--s) -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium leading-tight ${on ? "bg-ivory/90 text-night" : "bg-night text-ivory"}`}
          >
            <Icon aria-hidden size={24} />
            {label}
            {price && (
              <span className="absolute -top-1 right-0 flex items-center gap-0.5 rounded-full bg-gold-light px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-night">
                <Star size={10} aria-hidden className="fill-current" />
                {price}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Кто-то предлагает обняться: без согласия ничего не происходит */
export function HugAsk({ name, onYes, onNo }: { name: string; onYes: () => void; onNo: () => void }) {
  return (
    <div role="alertdialog" aria-label="Приглашение обняться" className="fade fixed inset-x-3 top-[calc(var(--safe-top)+64px)] z-30 mx-auto max-w-xs rounded-3xl bg-night p-3 text-ivory">
      <p className="flex items-center justify-center gap-2 text-center text-[14px] leading-snug">
        <HeartHandshake aria-hidden size={22} className="shrink-0 text-gold-light" />
        {name} хочет по-дружески обнять
      </p>
      <div className="mt-2.5 flex gap-2">
        <button type="button" onClick={onNo} className="press h-10 flex-1 rounded-2xl bg-ivory/10 text-[14px]">
          Не сейчас
        </button>
        <button type="button" onClick={onYes} className="press h-10 flex-1 rounded-2xl bg-gold-light text-[14px] font-medium text-night">
          Обнять
        </button>
      </div>
    </div>
  );
}
