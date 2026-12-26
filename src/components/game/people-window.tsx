import { ChevronRight } from "lucide-react";
import type { Look } from "@/lib/game/npc";
import { HeroPicture } from "./bits";
import { GameWindow } from "./window";

/** Кто сейчас в зале: подпись (ник или роль), ник и внешность. Нажать — карточка игрока */
export type Present = { id: number; name: string; nick: string; hero: Look };

export function PeopleWindow({ people, me, onPick, onClose }: { people: readonly Present[]; me: { nick: string; hero: Look } | null; onPick: (nick: string) => void; onClose: () => void }) {
  const row = (key: number, name: string, nick: string, hero: Look, mine: boolean) => (
    <li key={key}>
      <button type="button" disabled={!nick} onClick={() => onPick(nick)} className={`flex min-h-14 w-full items-center gap-3 px-3 py-1.5 text-left active:bg-ivory/8 ${mine ? "bg-gold/10" : ""}`}>
        <HeroPicture hero={hero} className="h-11 w-8.5 shrink-0 rounded-lg bg-raised object-cover" />
        <span className="min-w-0 flex-1 truncate text-[16px]">
          {name || "Гость"}
          {nick && nick !== name && !mine && <span className="text-soft"> · {nick}</span>}
          {mine && <span className="text-soft"> · вы</span>}
        </span>
        {nick && <ChevronRight size={17} aria-hidden className="shrink-0 text-muted" />}
      </button>
    </li>
  );
  return (
    <GameWindow label="Кто в зале" title={`Сейчас в зале: ${people.length + 1}`} onClose={onClose}>
      <ul className="divide-y divide-line overflow-hidden rounded-3xl bg-surface">
        {me && row(0, me.nick, me.nick, me.hero, true)}
        {people.toSorted((a, b) => a.name.localeCompare(b.name, "ru")).map((p) => row(p.id, p.name, p.nick, p.hero, false))}
      </ul>
    </GameWindow>
  );
}
