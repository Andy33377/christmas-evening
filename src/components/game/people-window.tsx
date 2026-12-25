import { ChevronRight } from "lucide-react";
import type { Hero } from "@/lib/heroes";
import { HeroPicture } from "./bits";
import { GameWindow } from "./window";

/** Кто сейчас в зале: ник и персонаж. Нажать — карточка игрока */
export type Present = { id: number; name: string; hero: Hero };

export function PeopleWindow({ people, me, onPick, onClose }: { people: readonly Present[]; me: { nick: string; hero: Hero } | null; onPick: (nick: string) => void; onClose: () => void }) {
  const row = (key: number, name: string, hero: Hero, mine: boolean) => (
    <li key={key}>
      <button type="button" disabled={!name} onClick={() => onPick(name)} className={`flex min-h-14 w-full items-center gap-3 px-3 py-1.5 text-left active:bg-ivory/8 ${mine ? "bg-gold/10" : ""}`}>
        <HeroPicture hero={hero} className="h-11 w-8.5 shrink-0 rounded-lg bg-raised object-cover" />
        <span className="min-w-0 flex-1 truncate text-[16px]">
          {name || "Гость"}
          {mine && <span className="text-soft"> · вы</span>}
        </span>
        {name && <ChevronRight size={17} aria-hidden className="shrink-0 text-muted" />}
      </button>
    </li>
  );
  return (
    <GameWindow label="Кто в зале" title={`Сейчас в зале: ${people.length + 1}`} onClose={onClose}>
      <ul className="divide-y divide-line overflow-hidden rounded-3xl bg-surface">
        {me && row(0, me.nick, me.hero, true)}
        {people.toSorted((a, b) => a.name.localeCompare(b.name, "ru")).map((p) => row(p.id, p.name, p.hero, false))}
      </ul>
    </GameWindow>
  );
}
