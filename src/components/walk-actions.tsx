"use client";

import { useState } from "react";
import { ArrowDownToLine, ArrowLeft, Backpack, Camera, Flower2, Gem, Gift, Hand, HandsFolded, Heart, HeartHandshake, Sparkles, Star, X, type LucideIcon } from "lucide-react";
import { GEAR, ITEMS, PROPOSE, type ItemId } from "@/lib/shop/items";
import { haptic } from "@/lib/telegram/webapp-client";

export type ActionId = "pray" | "kneel" | "salam" | "hug" | "propose" | "bag" | "photo" | `give-${ItemId}` | ItemId;

const ICONS: Record<ItemId, LucideIcon> = { ring: Gem, bouquet: Flower2, sparkler: Sparkles };

/** Круг действий поверх зала: по кругу — что можно сделать, в середине — закрыть */
export function ActionWheel({ owned, wear, praying, kneeling, onPick, onClose }: { owned: number; wear: number; praying: boolean; kneeling: boolean; onPick: (id: ActionId) => void; onClose: () => void }) {
  /** открыт круг подарков: что из своего отдать */
  const [gifts, setGifts] = useState(false);
  const all: { id: ActionId | "gifts"; label: string; Icon: LucideIcon; on?: boolean; price?: number }[] = gifts
    ? ITEMS.filter((i) => owned & i.bit).map((i) => ({ id: `give-${i.id}` as const, label: i.short, Icon: ICONS[i.id] }))
    : [
        { id: "pray", label: "Помолиться", Icon: HandsFolded, on: praying && !kneeling },
        { id: "kneel", label: "На колени", Icon: ArrowDownToLine, on: kneeling },
        { id: "salam", label: "Салам", Icon: Hand },
        { id: "hug", label: "Обнять", Icon: HeartHandshake },
        ...ITEMS.map((i) => ({ id: i.id, label: i.short, Icon: ICONS[i.id], on: !!(wear & i.bit), price: owned & i.bit ? undefined : i.stars })),
        { id: "bag", label: "Инвентарь", Icon: Backpack },
        ...(owned ? [{ id: "gifts" as const, label: "Подарить", Icon: Gift }] : []),
        ...(owned & GEAR.ring ? [{ id: "propose" as const, label: "Помолвка", Icon: Heart }] : []),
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
      className={`fade fixed inset-0 z-30 bg-night/55 [--cy:calc(50%+var(--safe-top)/2)] [--r:min(132px,35.5vw,(100dvh-var(--safe-top))/2-40px)] ${all.length > 8 ? "[--s:min(76px,var(--r)*0.6)]" : "[--s:min(76px,var(--r)*0.67)]"}`}
    >
      <button type="button" aria-label={gifts ? "Назад к действиям" : "Закрыть действия"} onClick={() => (gifts ? setGifts(false) : onClose())} className="press absolute left-1/2 top-(--cy) grid h-13 w-13 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-night text-ivory">
        {gifts ? <ArrowLeft size={22} aria-hidden /> : <X size={22} aria-hidden />}
      </button>
      {all.map(({ id, label, Icon, on, price }, i) => {
        const a = (i / all.length) * Math.PI * 2 - Math.PI / 2;
        return (
          <button
            key={id}
            type="button"
            aria-label={gifts ? `Подарить: ${label}` : price ? `${label}: купить за ${price} звёзд` : id === "propose" ? "Сделать предложение" : label}
            aria-pressed={on}
            onClick={() => {
              haptic("tap");
              if (id === "gifts") setGifts(true);
              else onPick(id);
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
      {/* девятой в круге тесно на маленьком экране: фото стоит отдельно, в углу */}
      {!gifts && (
        <button
          type="button"
          onClick={() => {
            haptic("tap");
            onPick("photo");
          }}
          className="press absolute bottom-[calc(var(--safe-bottom)+16px)] right-[calc(var(--safe-right)+16px)] flex h-17 w-17 flex-col items-center justify-center gap-0.5 rounded-full bg-night text-[11px] font-medium leading-tight text-ivory"
        >
          <Camera aria-hidden size={24} />
          Фото
        </button>
      )}
    </div>
  );
}

/** Что предлагают: обняться (0), вещь (её номер) или руку и сердце (PROPOSE) */
const ASKS: Record<number, { title: string; text: string; yes: string; no: string; Icon: LucideIcon }> = {
  0: { title: "Приглашение обняться", text: "хочет по-дружески обнять", yes: "Обнять", no: "Не сейчас", Icon: HeartHandshake },
  [GEAR.ring]: { title: "Подарок", text: "дарит вам кольцо", yes: "Принять", no: "Не сейчас", Icon: Gem },
  [GEAR.bouquet]: { title: "Подарок", text: "дарит вам букет", yes: "Принять", no: "Не сейчас", Icon: Flower2 },
  [GEAR.sparkler]: { title: "Подарок", text: "дарит вам бенгальский огонь", yes: "Принять", no: "Не сейчас", Icon: Sparkles },
  [PROPOSE]: { title: "Предложение", text: "делает вам предложение", yes: "Да!", no: "Нет", Icon: Heart },
};

/** Кто-то предлагает обняться, дарит вещь или зовёт замуж: без согласия ничего не происходит */
export function Ask({ name, item, onYes, onNo }: { name: string; item: number; onYes: () => void; onNo: () => void }) {
  const { title, text, yes, no, Icon } = ASKS[item] ?? ASKS[0];
  return (
    <div role="alertdialog" aria-label={title} className="fade fixed inset-x-3 top-[calc(var(--safe-top)+64px)] z-30 mx-auto max-w-xs rounded-3xl bg-night p-3 text-ivory">
      <p className="flex items-center justify-center gap-2 text-center text-[14px] leading-snug">
        <Icon aria-hidden size={22} className="shrink-0 text-gold-light" />
        {name} {text}
      </p>
      <div className="mt-2.5 flex gap-2">
        <button type="button" onClick={onNo} className="press h-10 flex-1 rounded-2xl bg-ivory/10 text-[14px]">
          {no}
        </button>
        <button type="button" onClick={onYes} className="press h-10 flex-1 rounded-2xl bg-gold-light text-[14px] font-medium text-night">
          {yes}
        </button>
      </div>
    </div>
  );
}
