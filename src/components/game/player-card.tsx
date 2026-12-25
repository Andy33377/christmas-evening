"use client";

import { useEffect, useState } from "react";
import { BADGES } from "@/lib/game/rules";
import type { PlayerCard } from "@/lib/game/service";
import type { Hero } from "@/lib/heroes";
import { tmaFetch } from "@/lib/telegram/webapp-client";
import { HeroPicture, LevelLine } from "./bits";
import { GameWindow } from "./window";

/** Кто это: ник, уровень и значки. Имени и ника в Telegram здесь нет */
export function PlayerWindow({ nick, onClose }: { nick: string; onClose: () => void }) {
  const [card, setCard] = useState<PlayerCard | "none" | null>(null);
  useEffect(() => {
    let over = false;
    tmaFetch(`/api/game/player?nick=${encodeURIComponent(nick)}`)
      .then((r) => (r.ok ? r.json() : "none"))
      .catch(() => "none")
      .then((c) => !over && setCard(c));
    return () => {
      over = true;
    };
  }, [nick]);
  return (
    <GameWindow label="Игрок" title={nick || "Гость"} onClose={onClose}>
      {card === null ? (
        <p className="py-10 text-center text-soft">Загрузка…</p>
      ) : card === "none" ? (
        <p className="py-8 text-center text-[15px] text-soft">Об этом игроке пока ничего нет</p>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <HeroPicture hero={card.hero as Hero} className="h-28 w-21 shrink-0 rounded-2xl bg-surface object-cover" />
            <div className="min-w-0 flex-1 space-y-2">
              <LevelLine xp={card.xp} />
              <p className="text-[14px] text-soft">
                Место в рейтинге: <span className="tabular-nums text-ivory">{card.place}</span> · опыт <span className="tabular-nums text-ivory">{card.xp}</span>
              </p>
            </div>
          </div>
          <Badges got={card.badges} />
        </div>
      )}
    </GameWindow>
  );
}

export function Badges({ got, all = false }: { got: readonly string[]; /** показать и те, которых ещё нет */ all?: boolean }) {
  const list = BADGES.filter((b) => all || got.includes(b.id));
  if (!list.length) return <p className="text-[14px] text-soft">Достижений пока нет</p>;
  return (
    <ul aria-label="Достижения" className="flex flex-wrap gap-2">
      {list.map((b) => (
        <li key={b.id} className={`rounded-full px-3 py-1.5 text-[13px] ${got.includes(b.id) ? "bg-gold/20 text-gold-light" : "bg-ivory/6 text-soft"}`}>
          {b.title}
          {!got.includes(b.id) && <span className="text-soft"> · {b.about}</span>}
        </li>
      ))}
    </ul>
  );
}
