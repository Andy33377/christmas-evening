"use client";

import { useEffect, useState } from "react";
import { Check, Clapperboard, DoorOpen, Footprints, Heart, Music2, Pointer, Snowflake, BookOpen, type LucideIcon } from "lucide-react";
import { shuffled } from "@/lib/game/rules";
import { REEL, trimmed, WASTE, type Shot } from "@/lib/game/studio";
import { PrimaryButton } from "@/components/ui";
import { haptic } from "@/lib/telegram/webapp-client";
import type { Clip } from "../camcorder";
import { play } from "../sounds";
import { ClipView } from "./bag";
import { GameWindow } from "./window";

const ICONS: Record<string, LucideIcon> = { open: Snowflake, guests: DoorOpen, choir: Music2, word: BookOpen, end: Heart, thumb: Pointer, shoes: Footprints };
const FRAME_MS = 1500;
/** Высота столбиков музыки: громче к середине, одинаково у всех */
const WAVE = Array.from({ length: 48 }, (_, i) => 0.3 + 0.7 * Math.abs(Math.sin(i * 1.3) * Math.cos(i * 0.37)));

function Card({ shot, big }: { shot: Shot; big?: boolean }) {
  const Icon = ICONS[shot.id] ?? Clapperboard;
  return (
    <span className={`flex items-center gap-3 ${big ? "flex-col justify-center text-center" : ""}`}>
      <Icon aria-hidden size={big ? 44 : 22} className="shrink-0 text-gold-light" />
      <span className="min-w-0">
        <span className={`block font-medium ${big ? "font-display text-[22px]" : "text-[15px] leading-snug"}`}>{shot.title}</span>
        <span className={`block text-soft ${big ? "text-[15px]" : "text-[13px] leading-snug"}`}>{shot.about}</span>
      </span>
    </span>
  );
}

/** Готовый ролик: кадры по очереди, между ними — то, что человек снял сам */
function Premiere({ clips }: { clips: readonly Clip[] }) {
  const [all] = useState(() => REEL.flatMap((shot, i): (Shot | Clip)[] => (clips[i] ? [shot, clips[i]] : [shot])));
  const [n, setN] = useState(0);
  const now = all[n % all.length];
  const own = "sheet" in now;
  useEffect(() => {
    if (own) return;
    const t = setTimeout(() => setN((k) => k + 1), FRAME_MS);
    return () => clearTimeout(t);
  }, [n, own]);
  return (
    <div className="mx-auto max-w-md overflow-hidden rounded-2xl bg-surface">
      {"sheet" in now ? (
        <ClipView key={n} clip={now} className="rounded-none!" onEnd={() => setN((k) => k + 1)} />
      ) : (
        <div key={n} className="fade grid aspect-video place-items-center p-4">
          <Card shot={now} big />
        </div>
      )}
      <div className="flex gap-1 p-2">
        {all.map((_, i) => (
          <span key={i} className={`h-1 flex-1 rounded-full ${i <= n % all.length ? "bg-gold-light" : "bg-ivory/15"}`} />
        ))}
      </div>
    </div>
  );
}

/** Монтаж: собрать кадры по порядку, выбросить брак и обрезать музыку ровно под ролик */
export function MontageWindow({ clips, onDone, onClose }: { clips: readonly Clip[]; onDone: () => void; onClose: () => void }) {
  const [pile] = useState(() => shuffled<Shot>([...REEL, ...WASTE], String(Math.random())));
  const [taken, setTaken] = useState(0);
  const [wrong, setWrong] = useState<string | null>(null);
  const [cut, setCut] = useState(1);
  const [over, setOver] = useState(false);
  const music = taken === REEL.length;
  const pick = (id: string) => {
    if (id === REEL[taken].id) {
      haptic("select");
      setWrong(null);
      setTaken(taken + 1);
    } else {
      haptic("error");
      setWrong(id);
    }
  };
  const fits = trimmed(cut);
  const finish = () => {
    haptic("success");
    play("bells");
    setOver(true);
    onDone();
  };
  return (
    <GameWindow
      label="Монтаж"
      title={over ? "Премьера!" : music ? "Положите музыку" : "Соберите ролик"}
      onClose={onClose}
      wide
      footer={over ? <PrimaryButton onClick={onClose}>Готово</PrimaryButton> : music ? <PrimaryButton disabled={!fits} onClick={finish}>Собрать ролик</PrimaryButton> : undefined}
    >
      {over ? (
        <Premiere clips={clips} />
      ) : (
        <>
          <p className="mb-3 text-[14px] leading-snug text-soft">{music ? "Музыка длиннее ролика. Обрежьте её там, где кончаются титры." : "Нажимайте кадры в том порядке, как они пойдут. Неудачные оставьте."}</p>
          <div aria-label="Дорожка" role="group" className="rounded-2xl bg-surface p-2">
            <ol className="flex gap-1" style={{ width: "72%" }}>
              {REEL.map((shot, i) => {
                const Icon = ICONS[shot.id];
                return (
                  <li key={shot.id} aria-label={i < taken ? shot.title : `Место ${i + 1}`} className={`grid h-14 min-w-0 flex-1 place-items-center rounded-lg text-[13px] tabular-nums ${i < taken ? "bg-emerald" : "border border-dashed border-ivory/25 text-soft"}`}>
                    {i < taken ? <Icon aria-hidden size={22} /> : i + 1}
                  </li>
                );
              })}
            </ol>
            {music && (
              <div className="relative mt-2 h-12">
                <div aria-hidden className="absolute inset-0 flex items-center gap-px">
                  {WAVE.map((h, i) => (
                    <span key={i} style={{ height: `${h * 100}%` }} className={`flex-1 rounded-full ${i / WAVE.length < cut ? (fits ? "bg-gold-light" : "bg-ivory/70") : "bg-ivory/15"}`} />
                  ))}
                </div>
                <span aria-hidden className={`absolute inset-y-0 w-1 -translate-x-1/2 rounded-full ${fits ? "bg-gold-light" : "bg-ivory"}`} style={{ left: `${cut * 100}%` }} />
                <input type="range" min={0.3} max={1} step={0.01} value={cut} aria-label="Где кончается музыка" onChange={(e) => setCut(Number(e.target.value))} className="absolute inset-y-0 right-0 h-full w-[70%] cursor-ew-resize opacity-0" />
              </div>
            )}
          </div>
          {music ? (
            <p aria-live="polite" className="mt-3 flex items-center justify-center gap-2 text-center text-[15px]">
              {fits ? (
                <>
                  <Check aria-hidden size={18} className="text-gold-light" /> Ровно под титры
                </>
              ) : (
                "Тяните край музыки пальцем"
              )}
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-1.5 short:grid-cols-3">
              {pile
                .filter((s) => REEL.findIndex((r) => r.id === s.id) >= taken || WASTE.some((w) => w.id === s.id))
                .map((s) => (
                  <button key={s.id} type="button" onClick={() => pick(s.id)} className={`press min-h-14 rounded-2xl px-3 py-2 text-left ${wrong === s.id ? "bg-danger/25" : "bg-raised"}`}>
                    <Card shot={s} />
                  </button>
                ))}
            </div>
          )}
        </>
      )}
    </GameWindow>
  );
}
