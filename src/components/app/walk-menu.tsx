"use client";

import { CITY } from "@/lib/city";
import { useEffect, useRef, useState } from "react";
import { ListChecks, Trophy, X } from "lucide-react";
import { HeroPicture, LevelLine } from "@/components/game/bits";
import type { Tab } from "@/components/game/panel";
import type { Game } from "@/components/game/use-game";
import { PrimaryButton, SecondaryButton } from "@/components/ui";
import { HdButton } from "./hd-button";
import { cleanNick, NICK, nickFits } from "@/lib/game/rules";
import { haptic } from "@/lib/telegram/webapp-client";
import { NPCS, type Npc } from "@/lib/game/npc";
import { GOLD, type Hero } from "@/lib/heroes";

type Sex = "man" | "woman";
const LOOKS: Record<Sex, Hero[]> = { man: ["a", "c", "e"], woman: ["b", "d", "f"] };
const WORDS: Record<Sex, string> = { man: "Парень", woman: "Девушка" };
const ABOUT: Record<Hero, string> = { a: "красный свитер", b: "белый свитер", c: "серый свитер", d: "зелёный свитер", e: "куртка", f: "синий свитер", g: "жёлтый свитер" };
const sexOf = (h: Hero): Sex => (LOOKS.woman.includes(h) ? "woman" : "man");

type Props = {
  game: Game;
  gold: boolean;
  /** персонаж от организатора: внешность выбирать не нужно */
  npc: Npc | null;
  /** кого человек выбрал сейчас; null — ещё никого: пол по имени не угадываем */
  hero: Hero | null;
  onHero: (h: Hero) => void;
  /** зал готов: войти можно сразу */
  ready: boolean;
  /** меню открыто с прогулки: человек только меняет внешность или ник */
  changing: boolean;
  onEnter: () => void;
  onOpen: (tab: Tab) => void;
  onClose: () => void;
};

/** Меню перед прогулкой: кто вы, как вас зовут в игре. Оно непрозрачное: пока человек выбирает, зал под ним готовится, и входит он без рывков */
export function WalkMenu({ game, gold, npc, hero, onHero, ready, changing, onEnter, onOpen, onClose }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const { state, player } = game;
  /** null — человек ник не трогал: показываем его прежний или имя из Telegram */
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<"choose" | "saving" | "waiting">("choose");
  const nick = typed ?? player?.nick ?? state?.suggest ?? "";
  const sex = hero && sexOf(hero);
  const looks = (s: Sex) => LOOKS[s].map((h) => (gold && h === "a" ? GOLD : h));

  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  const enter = useRef(onEnter);
  useEffect(() => {
    enter.current = onEnter;
  });
  useEffect(() => {
    if (step === "waiting" && (ready || changing)) enter.current();
  }, [step, ready, changing]);

  const pick = (h: Hero) => {
    haptic("select");
    onHero(h);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hero || step !== "choose") return;
    const clean = cleanNick(nick);
    if (!nickFits(clean)) return setError(`Ник: от ${NICK.min} до ${NICK.max} букв и цифр`);
    (document.activeElement as HTMLElement | null)?.blur?.(); // убрать клавиатуру до входа в зал
    haptic("tap");
    setError(null);
    setStep("saving");
    const fault = await game.save(clean, hero, typed === null && !player);
    if (fault) {
      haptic("error");
      setError(fault);
      return setStep("choose");
    }
    setStep("waiting");
  };
  const busy = step !== "choose";

  return (
    <div
      ref={box}
      role="dialog"
      aria-modal
      aria-label="Вход в зал"
      data-window
      tabIndex={-1}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
      className="fade fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-night text-ivory outline-none"
    >
      <form onSubmit={submit} className="mx-auto flex min-h-full max-w-md flex-col pb-[calc(var(--safe-bottom)+16px)] pl-[calc(var(--safe-left)+16px)] pr-[calc(var(--safe-right)+16px)] pt-[calc(var(--safe-top)+10px)] short:max-w-4xl">
        <header className="flex items-center justify-between gap-3">
          <h2 className="font-display text-[22px] font-medium tracking-[-0.01em]">{changing ? "Кто вы в зале" : "Вход в зал"}</h2>
          <button type="button" aria-label="Закрыть" onClick={onClose} className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ivory/10">
            <X size={20} aria-hidden />
          </button>
        </header>

        <div className="mt-3 flex flex-1 flex-col gap-5 short:mt-1 short:flex-row short:gap-6">
          {npc ? (
            <section aria-label="Ваша роль" className="flex flex-col items-center rounded-3xl bg-surface p-4 text-center short:flex-1">
              <HeroPicture hero={npc} className="fade h-[clamp(11rem,32dvh,19rem)] w-auto" />
              <h3 className="mt-3 font-display text-[22px] font-medium">Вы играете: {NPCS[npc].name}</h3>
              <p className="mt-1 text-pretty text-[14px] leading-snug text-soft">Роль вам дал организатор. Все увидят вас в этом образе и с этим именем.</p>
            </section>
          ) : (
          <section className="short:flex-1">
            <div role="radiogroup" aria-label="Кем вы войдёте" className="grid grid-cols-2 gap-1 rounded-2xl bg-surface p-1">
              {(["man", "woman"] as const).map((s) => (
                <button key={s} type="button" role="radio" aria-checked={sex === s} onClick={() => sex !== s && pick(looks(s)[0])} className={`h-11 rounded-xl text-[16px] font-medium transition-colors ${sex === s ? "bg-ivory/85 text-night" : "text-ivory"}`}>
                  {WORDS[s]}
                </button>
              ))}
            </div>
            {/* на высоком экране выбранного человека видно крупно */}
            {hero && (
              <div className="mt-3 hidden justify-center rounded-3xl bg-surface min-[380px]:[@media(min-height:740px)]:flex">
                <HeroPicture key={hero} hero={hero} className="fade h-[clamp(11rem,28dvh,17rem)] w-auto" />
              </div>
            )}
            <div role="group" aria-label="Внешность" className={`mt-3 grid gap-2 ${sex ? "grid-cols-3" : "grid-cols-2"}`}>
              {(sex ? looks(sex) : [looks("man")[0], looks("woman")[0]]).map((h) => (
                <button
                  key={h}
                  type="button"
                  aria-pressed={hero === h}
                  aria-label={`${WORDS[sexOf(h)]}, ${ABOUT[h]}`}
                  onClick={() => pick(h)}
                  className={`press overflow-hidden rounded-2xl bg-surface ${hero === h ? "shadow-[inset_0_0_0_2px_var(--color-gold)]" : ""}`}
                >
                  <HeroPicture hero={h} className={`fade mx-auto object-top short:h-36 ${sex ? "aspect-3/4 w-full object-cover" : "h-44 w-auto"}`} />
                </button>
              ))}
            </div>
            {!sex && <p className="mt-2 text-center text-[13px] text-soft">Выберите, кем вы пойдёте по залу</p>}
          </section>
          )}

          <section className="flex flex-col gap-4 short:flex-1 short:gap-3">
            <label className="block">
              <span className="mb-1.5 block text-[14px] text-soft">Ваш ник</span>
              <input
                value={nick}
                onChange={(e) => {
                  setError(null);
                  setTyped(e.target.value);
                }}
                maxLength={NICK.max}
                autoComplete="off"
                autoCapitalize="words"
                enterKeyHint="go"
                aria-invalid={!!error}
                className="h-12 w-full rounded-2xl bg-raised px-4 text-[17px] text-ivory outline-none ring-gold/70 focus:ring-2"
              />
              <span role={error ? "alert" : undefined} className={`mt-1.5 block text-[13px] leading-snug ${error ? "text-[#f3b4b4]" : "text-soft"}`}>
                {error ?? (npc ? "Его увидят в вашей карточке и в рейтинге" : "Его увидят все в зале и в рейтинге")}
              </span>
            </label>
            {player && (
              <div className="rounded-2xl bg-surface px-4 py-3">
                <LevelLine xp={game.xp} />
              </div>
            )}
            {!changing && (
              <div className="grid grid-cols-2 gap-2">
                <SecondaryButton onClick={() => onOpen("tasks")}>
                  <ListChecks size={18} aria-hidden /> Задания
                </SecondaryButton>
                <SecondaryButton onClick={() => onOpen("top")}>
                  <Trophy size={18} aria-hidden /> Рейтинг
                </SecondaryButton>
              </div>
            )}
            <div className="mt-auto pt-1">
              <PrimaryButton type="submit" disabled={!hero || busy || !nick.trim()}>
                {changing ? (busy ? "Сохраняем…" : "Готово") : busy ? "Входим…" : "Войти"}
              </PrimaryButton>
              {!changing && (
                <p role="status" className="mt-2 text-center text-[13px] text-soft">
                  {!hero ? "Зал готовится" : ready ? "Зал готов" : "Готовим зал, чтобы всё шло плавно…"}
                </p>
              )}
              <div className="mt-3">
                <HdButton />
              </div>
              <p className="mt-2 text-center text-[11px] text-soft">Карта города: {CITY.source}</p>
            </div>
          </section>
        </div>
      </form>
    </div>
  );
}
