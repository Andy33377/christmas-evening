"use client";

import { useEffect, useRef, useState } from "react";
import { Flower2, Gem, Sparkles, Trash2, Video, type LucideIcon } from "lucide-react";
import { FILM } from "@/lib/game/camera";
import { ITEMS, type ItemId } from "@/lib/shop/items";
import { haptic } from "@/lib/telegram/webapp-client";
import type { CamView, Clip } from "../camcorder";
import { GameWindow } from "./window";

/** Запись по кругу: кадры берутся с одной картинки */
export function ClipView({ clip, className = "", onEnd }: { clip: Clip; className?: string; /** запись показана один раз */ onEnd?: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const end = useRef(onEnd);
  useEffect(() => {
    end.current = onEnd;
  });
  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    let n = 0;
    const draw = () => {
      ctx.drawImage(clip.sheet, (n % FILM.cols) * FILM.w, Math.floor(n / FILM.cols) * FILM.h, FILM.w, FILM.h, 0, 0, FILM.w, FILM.h);
      if (++n < clip.frames) return;
      n = 0;
      end.current?.();
    };
    draw();
    const t = setInterval(draw, 1000 / FILM.fps);
    return () => clearInterval(t);
  }, [clip]);
  return <canvas ref={canvas} width={FILM.w} height={FILM.h} className={`block aspect-video w-full rounded-xl bg-raised object-cover ${className}`} />;
}

const ICONS: Record<ItemId, LucideIcon> = { ring: Gem, bouquet: Flower2, sparkler: Sparkles };
const small = "press h-10 shrink-0 rounded-full bg-ivory/12 px-4 text-[14px] font-medium";

/** Инвентарь: камера, свои вещи и всё, что снято */
export function BagWindow({ cam, owned, wear, onHand, onReturn, onErase, onItem, onClose }: { cam: CamView; owned: number; wear: number; onHand: (yes: boolean) => void; onReturn: () => void; onErase: (id: number) => void; onItem: (id: ItemId) => void; onClose: () => void }) {
  const items = ITEMS.filter((i) => owned & i.bit);
  return (
    <GameWindow label="Инвентарь" title="Инвентарь" onClose={onClose} wide>
      <ul className="divide-y divide-line overflow-hidden rounded-3xl bg-surface">
        <li className="flex items-center gap-3 px-4 py-3">
          <Video aria-hidden size={24} className={cam.have ? "shrink-0 text-gold-light" : "shrink-0 text-soft"} />
          <p className="min-w-0 flex-1 text-[15px] leading-snug">
            Камера
            <span className="block text-[13px] text-soft">{cam.have ? (cam.hand ? "В руке" : "Убрана") : "Возьмите в студии Эдика на нижнем этаже, у молодёжного зала"}</span>
          </p>
          {cam.have && (
            <span className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => onHand(!cam.hand)} className={small}>
                {cam.hand ? "Убрать" : "Взять в руку"}
              </button>
              <button type="button" aria-label="Вернуть камеру в студию" onClick={onReturn} className={small}>
                Вернуть
              </button>
            </span>
          )}
        </li>
        {items.map((i) => {
          const Icon = ICONS[i.id];
          const on = !!(wear & i.bit);
          return (
            <li key={i.id} className="flex items-center gap-3 px-4 py-3">
              <Icon aria-hidden size={24} className="shrink-0 text-gold-light" />
              <span className="flex-1 text-[15px]">{i.short}</span>
              <button type="button" aria-label={`${i.short}: ${on ? "убрать" : "достать"}`} onClick={() => onItem(i.id)} className={small}>
                {on ? "Убрать" : "Достать"}
              </button>
            </li>
          );
        })}
      </ul>
      <h3 className="mb-2 mt-5 text-[15px] font-medium">
        Мои записи <span className="tabular-nums text-soft">{cam.clips.length} из {FILM.clips}</span>
        <span className="block text-[13px] font-normal text-soft">Хранятся только в телефоне, пока открыто приложение</span>
      </h3>
      {cam.clips.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 short:grid-cols-3">
          {cam.clips.map((c, i) => (
            <li key={c.id} className="relative">
              <ClipView clip={c} />
              <button
                type="button"
                aria-label={`Удалить запись ${i + 1}`}
                onClick={() => {
                  haptic("tap");
                  onErase(c.id);
                }}
                className="press absolute right-1 top-1 grid h-11 w-11 place-items-center rounded-full bg-night/75"
              >
                <Trash2 aria-hidden size={18} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-3xl bg-surface px-4 py-4 text-[14px] leading-snug text-soft">Пока пусто. Возьмите камеру в руку и нажмите «Снимать»</p>
      )}
    </GameWindow>
  );
}

/** Видоискатель поверх зала: рамка, красная точка и сколько плёнки осталось */
export function Finder({ cam }: { cam: CamView }) {
  const corner = `absolute h-8 w-8 transition-colors ${cam.aim ? "border-gold-light" : "border-ivory/80"}`;
  return (
    <div role="status" aria-label={cam.rec ? "Идёт запись" : "Камера готова"} className="pointer-events-none absolute inset-0 z-10 text-ivory [text-shadow:0_1px_3px_#000]">
      <div className="absolute left-1/2 top-1/2 aspect-video w-[min(100%-32px,(100dvh-150px)*16/9)] -translate-x-1/2 -translate-y-1/2">
        <span className={`${corner} left-0 top-0 border-l-2 border-t-2`} />
        <span className={`${corner} right-0 top-0 border-r-2 border-t-2`} />
        <span className={`${corner} bottom-0 left-0 border-b-2 border-l-2`} />
        <span className={`${corner} bottom-0 right-0 border-b-2 border-r-2`} />
        <p className="absolute left-3 top-2.5 flex items-center gap-2 text-[15px] tabular-nums">
          {cam.rec && <span aria-hidden className="h-3 w-3 animate-pulse rounded-full bg-red-500 motion-reduce:animate-none" />}
          {cam.rec ? <Clock /> : "Готова"}
        </p>
        <p className="absolute right-3 top-2.5 text-[15px] tabular-nums">Плёнка: {FILM.clips - cam.clips.length} из {FILM.clips}</p>
        {cam.aim && <p className="absolute inset-x-0 bottom-3 text-center text-[15px] font-medium text-gold-light">{cam.rec ? "Держите в кадре" : "В кадре. Включайте запись"}</p>}
      </div>
    </div>
  );
}

function Clock() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setS((n) => Math.min(FILM.seconds, n + 1)), 1000);
    return () => clearInterval(t);
  }, []);
  return <>0:0{s} из 0:0{FILM.seconds}</>;
}
