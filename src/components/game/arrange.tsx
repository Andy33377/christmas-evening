"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { shuffled } from "@/lib/game/rules";
import { EVENTS, PUZZLE } from "@/lib/game/scripture";
import { PrimaryButton } from "@/components/ui";
import { haptic } from "@/lib/telegram/webapp-client";
import { GameWindow } from "./window";

/** Нажимать по порядку: события Рождества или слова стиха. Ошибка ничего не сбрасывает, просто не засчитывается */
function useOrder(items: readonly string[]) {
  const [mixed] = useState(() => shuffled(items, String(Math.random())));
  const [taken, setTaken] = useState(0);
  const [wrong, setWrong] = useState<string | null>(null);
  const [misses, setMisses] = useState(0);
  const pick = (item: string) => {
    if (item === items[taken]) {
      haptic("select");
      setWrong(null);
      setTaken(taken + 1);
    } else {
      haptic("error");
      setWrong(item);
      setMisses(misses + 1);
    }
  };
  return { rest: mixed.filter((x) => items.indexOf(x) >= taken), taken, over: taken === items.length, wrong, misses, pick };
}

const Done = ({ onClose }: { onClose: () => void }) => <PrimaryButton onClick={onClose}>Готово</PrimaryButton>;
const Misses = ({ n }: { n: number }) => <p className="mt-2 text-center text-[13px] text-soft">{n ? `Промахов: ${n}` : "Без ошибок"}</p>;

export function OrderWindow({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const o = useOrder(EVENTS.map((e) => e.text));
  return (
    <GameWindow label="События по порядку" title={o.over ? "Всё по порядку" : "Что было раньше?"} onClose={onClose} wide footer={o.over ? <Done onClose={onClose} /> : undefined}>
      {!o.over && <p className="mb-3 text-[14px] leading-snug text-soft">Нажимайте события в том порядке, как они произошли.</p>}
      <ol className="space-y-1.5">
        {EVENTS.slice(0, o.taken).map((e, i) => (
          <li key={e.text} className="flex items-center gap-3 rounded-2xl bg-emerald/50 px-3 py-2 text-[15px] leading-snug">
            <span className="w-4 shrink-0 text-center tabular-nums text-gold-light">{i + 1}</span>
            <span className="flex-1">{e.text}</span>
            <span className="shrink-0 text-[12px] text-ivory/70">{e.ref}</span>
          </li>
        ))}
      </ol>
      <div className="mt-1.5 grid gap-1.5 short:grid-cols-2">
        {o.rest.map((text) => (
          <button
            key={text}
            type="button"
            onClick={() => {
              if (o.taken === EVENTS.length - 1 && text === EVENTS[o.taken].text) onDone();
              o.pick(text);
            }}
            className={`press min-h-12 rounded-2xl px-3.5 py-2 text-left text-[15px] leading-snug ${o.wrong === text ? "bg-danger/25" : "bg-raised"}`}
          >
            {text}
          </button>
        ))}
      </div>
      {o.over && <Misses n={o.misses} />}
    </GameWindow>
  );
}

export function PuzzleWindow({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const o = useOrder(PUZZLE.words);
  return (
    <GameWindow label="Соберите стих" title={o.over ? "Стих собран" : "Соберите стих"} onClose={onClose} wide footer={o.over ? <Done onClose={onClose} /> : undefined}>
      <p aria-live="polite" className="flex min-h-24 items-center justify-center rounded-2xl bg-surface px-4 py-3 text-center font-display text-[19px] leading-snug text-balance short:min-h-16">
        {o.taken ? `${PUZZLE.words.slice(0, o.taken).join(" ")}${o.over ? "." : "…"}` : <span className="font-sans text-[14px] text-soft">Нажимайте слова по порядку</span>}
      </p>
      <p className="mt-2 text-center text-[13px] text-gold-light">{PUZZLE.ref}</p>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {o.rest.map((word) => (
          <button
            key={word}
            type="button"
            onClick={() => {
              if (o.taken === PUZZLE.words.length - 1) onDone();
              o.pick(word);
            }}
            className={`press h-11 rounded-full px-4 text-[16px] ${o.wrong === word ? "bg-danger/25" : "bg-raised"}`}
          >
            {word}
          </button>
        ))}
      </div>
      {o.over && (
        <>
          <Check aria-hidden size={34} className="mx-auto mt-2 text-gold-light" />
          <Misses n={o.misses} />
        </>
      )}
    </GameWindow>
  );
}
