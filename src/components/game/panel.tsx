"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronRight, X } from "lucide-react";
import { BADGES, DAILIES, dailiesFor, DAILY_QUIZ, DAILY_XP, DEEDS, EXTRA, SECRET, PRICES, STORY, TEAM, TRY_OUT, type Deed, type Quest } from "@/lib/game/rules";
import { CHURCH, GARDEN, quests, STREET, STUDIO } from "@/lib/game/errands";
import type { Period, Top } from "@/lib/game/service";
import { haptic, tmaFetch } from "@/lib/telegram/webapp-client";
import type { Hero } from "@/lib/heroes";
import { HeroPicture, LevelLine, Xp } from "./bits";
import { Badges, PlayerWindow } from "./player-card";
import { Quiz } from "./quiz";
import type { Game } from "./use-game";
import { useFreeCursor } from "./window";

export type Tab = "tasks" | "quiz" | "top";
const TABS: { id: Tab; label: string }[] = [
  { id: "tasks", label: "Задания" },
  { id: "quiz", label: "Викторина" },
  { id: "top", label: "Рейтинг" },
];

type Props = { /** взять поручение: можно только в зале */ onErrand?: (id: Deed) => void; game: Game; tab: Tab; onTab: (t: Tab) => void; onClose: () => void; /** человек сейчас в зале: игру на время можно начать */ onRace?: () => void; /** то же командой: в зале есть кто-то ещё */ onTeam?: () => void; /** сменить персонажа и ник */ onChange?: () => void };

/** Задания, викторина и рейтинг во весь экран. Пока окно открыто, зал под ним не рисуется */
export default function GamePanel({ game, tab, onTab, onClose, onRace, onTeam, onErrand, onChange }: Props) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  useFreeCursor();
  const { player } = game;
  return (
    <section
      ref={box}
      role="dialog"
      aria-modal
      aria-label="Задания и рейтинг"
      data-window
      tabIndex={-1}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
      className="fade fixed inset-0 z-40 flex flex-col bg-night text-ivory outline-none"
    >
      <header className="mx-auto w-full max-w-2xl space-y-3 pb-3 pl-[calc(var(--safe-left)+16px)] pr-[calc(var(--safe-right)+16px)] pt-[calc(var(--safe-top)+10px)]">
        <div className="flex items-center gap-3">
          <div role="tablist" aria-label="Разделы игры" className="flex min-w-0 flex-1 rounded-full bg-surface p-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => {
                  haptic("select");
                  onTab(t.id);
                }}
                className={`h-9 min-w-0 flex-1 rounded-full text-[14px] font-medium max-[359px]:text-[13px] ${tab === t.id ? "bg-ivory/14 text-ivory" : "text-soft"}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button type="button" aria-label="Закрыть" onClick={onClose} className="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ivory/10">
            <X size={20} aria-hidden />
          </button>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto max-w-2xl pb-[calc(var(--safe-bottom)+24px)] pl-[calc(var(--safe-left)+16px)] pr-[calc(var(--safe-right)+16px)]">
          {!player ? (
            <p className="py-14 text-center text-soft">Сначала войдите в зал: там выбирают ник и персонажа.</p>
          ) : tab === "tasks" ? (
            <Tasks game={game} onErrand={onErrand} onRace={onRace} onTeam={onTeam} onChange={onChange} onQuiz={() => onTab("quiz")} />
          ) : tab === "quiz" ? (
            <Quiz game={game} />
          ) : (
            <Rating />
          )}
        </div>
      </div>
    </section>
  );
}

function Tasks({ game, onRace, onTeam, onErrand, onChange, onQuiz }: { onErrand?: (id: Deed) => void; game: Game; onRace?: () => void; onTeam?: () => void; onChange?: () => void; onQuiz: () => void }) {
  const { done, daily, state, player, xp, points, level } = game;
  const got = BADGES.filter((b) => b.got({ done, quiz: state!.quiz, streak: state!.streak, level })).map((b) => b.id);
  const step = STORY.find((q) => !q.parts.every((p) => done.has(p)));
  const start = (go?: () => void, label?: string) =>
    go && (
      <button type="button" aria-label={label} onClick={go} className="press h-9 shrink-0 rounded-full bg-gold-light px-4 text-[14px] font-medium text-night">
        Начать
      </button>
    );
  const race = start(onRace);
  const row = (q: Quest) => <QuestRow key={q.id} quest={q} done={done} current={q === step} action={q.id === "race" ? race : q.id === "tbells" ? start(onTeam, "Начать командой") : undefined} />;
  /** поручения: за каждым видно, сколько за него дают и сколько оно стоит */
  const errand = (q: Quest) => {
    const id = q.parts[0];
    const price = PRICES[id];
    return (
      <QuestRow
        key={q.id}
        quest={price ? { ...q, hint: `Стоит ${price} баллов. ${q.hint}` } : q}
        done={done}
        current={false}
        action={
          onErrand && !done.has(id) ? (
            <span className="flex shrink-0 items-center gap-3">
              <Xp value={DEEDS[id]} />
              <button type="button" aria-label={`Начать: ${q.title}`} onClick={() => onErrand(id)} className="press h-9 rounded-full bg-ivory/12 px-4 text-[14px] font-medium">
                Начать
              </button>
            </span>
          ) : undefined
        }
      />
    );
  };
  return (
    <div className="space-y-6">
      <section className="flex items-center gap-4 rounded-3xl bg-surface p-4">
        <HeroPicture hero={player!.hero as Hero} className="h-20 w-15 shrink-0 rounded-xl bg-raised object-cover" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center justify-between gap-2">
            <span className="truncate text-[17px] font-semibold">{player!.nick}</span>
            {onChange && (
              <button type="button" onClick={onChange} className="press -my-2 h-9 shrink-0 text-[14px] text-gold-light">
                Изменить
              </button>
            )}
          </p>
          <div className="mt-1.5">
            <LevelLine xp={xp} />
          </div>
          <p className="mt-1.5 text-[14px] text-soft">
            Баллы: <b className="font-medium tabular-nums text-ivory">{points}</b>
            {!done.has("register") && ". Накопите 100 на регистрацию в игре"}
          </p>
        </div>
      </section>

      <Block title="История: подготовьте церковь к Рождеству">{STORY.map(row)}</Block>

      <Block title="Сегодня">
        {dailiesFor(state!.day).map((id) => (
          <li key={id} className="flex items-center gap-3 px-4 py-3">
            <Mark on={daily.has(id)} />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] leading-snug">{DAILIES[id].title}</span>
              <span className="block text-[13px] leading-snug text-soft">{id === "quiz" ? `Верных сегодня: ${Math.min(DAILY_QUIZ, state!.quizToday)} из ${DAILY_QUIZ}` : DAILIES[id].hint}</span>
            </span>
            {!daily.has(id) &&
              (id === "quiz" ? (
                <button type="button" aria-label="Открыть викторину" onClick={onQuiz} className="press grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ivory/10">
                  <ChevronRight size={18} aria-hidden />
                </button>
              ) : id === "race" ? (
                race
              ) : null)}
            {!(id === "race" && race && !daily.has(id)) && <Xp value={DAILY_XP} className={daily.has(id) ? "opacity-50" : ""} />}
          </li>
        ))}
      </Block>

      <Fold title="На улице" all={quests(STREET)} done={done} row={errand} note={onErrand ? undefined : "Начать можно, когда вы в зале"} />
      <Fold title="Сад за церковью" all={quests(GARDEN)} done={done} row={errand} />
      <Fold title="Студия Эдика" all={quests(STUDIO)} done={done} row={errand} />
      <Fold title="Помощь в церкви" all={quests(CHURCH)} done={done} row={errand} />
      <Fold title="Попробуйте всё" all={TRY_OUT} done={done} row={row} />

      <Block title="Вместе с другими">{TEAM.map(row)}</Block>

      <Block title="Ещё в зале">{EXTRA.map(row)}</Block>

      <Block title={`Секреты: ${SECRET.filter((q) => done.has(q.id)).length} из ${SECRET.length}`}>
        {SECRET.map((q) => {
          const found = done.has(q.id);
          return (
            <li key={q.id} className="flex items-center gap-3 px-4 py-3">
              <Mark on={found} />
              <span className="min-w-0 flex-1 text-[15px] leading-snug">
                {found ? q.title : "???"}
                <span className="block text-[13px] text-soft">{found ? q.hint : "Найдите сами"}</span>
              </span>
            </li>
          );
        })}
      </Block>

      <section>
        <h3 className="mb-2.5 text-[15px] font-medium">
          Достижения <span className="tabular-nums text-soft">{got.length} из {BADGES.length}</span>
        </h3>
        <Badges got={got} all />
      </section>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2.5 text-[15px] font-medium">{title}</h3>
      <ul className="divide-y divide-line overflow-hidden rounded-3xl bg-surface">{children}</ul>
    </section>
  );
}

const SHORT = 5;
/** Длинный список: сначала то, что ещё не сделано, остальное — по кнопке */
function Fold({ title, all, done, row, note }: { title: string; all: readonly Quest[]; done: ReadonlySet<string>; row: (q: Quest) => React.ReactNode; note?: string }) {
  const [open, setOpen] = useState(false);
  const ready = (q: Quest) => q.parts.every((p) => done.has(p));
  const sorted = [...all.filter((q) => !ready(q)), ...all.filter(ready)];
  return (
    <section>
      <h3 className="mb-2.5 text-[15px] font-medium">
        {title} <span className="tabular-nums text-soft">{all.filter(ready).length} из {all.length}</span>
        {note && <span className="block text-[13px] font-normal text-soft">{note}</span>}
      </h3>
      <ul className="divide-y divide-line overflow-hidden rounded-3xl bg-surface">
        {(open ? sorted : sorted.slice(0, SHORT)).map(row)}
        {!open && all.length > SHORT && (
          <li>
            <button type="button" aria-label={`${title}: показать все`} onClick={() => setOpen(true)} className="h-12 w-full text-[15px] text-gold-light active:bg-ivory/8">
              Показать все
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}

function Mark({ on }: { on: boolean }) {
  return (
    <span aria-label={on ? "Сделано" : "Не сделано"} role="img" className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${on ? "bg-emerald text-ivory" : "border border-ivory/25"}`}>
      {on && <Check size={15} aria-hidden />}
    </span>
  );
}

function QuestRow({ quest, done, current, action }: { quest: Quest; done: ReadonlySet<string>; current: boolean; action?: React.ReactNode }) {
  const have = quest.parts.filter((p) => done.has(p)).length;
  const over = have === quest.parts.length;
  const xp = quest.parts.reduce((s, p) => s + DEEDS[p], 0);
  return (
    <li aria-current={current ? "step" : undefined} className={`flex items-center gap-3 px-4 py-3 ${current ? "bg-gold/10" : ""}`}>
      <Mark on={over} />
      <span className="min-w-0 flex-1">
        <span className={`block text-[15px] leading-snug ${over ? "text-soft" : ""}`}>
          {quest.title}
          {quest.parts.length > 1 && <span className="whitespace-nowrap tabular-nums text-soft"> · {have} из {quest.parts.length}</span>}
        </span>
        {!over && <span className="block text-[13px] leading-snug text-soft">{quest.hint}</span>}
      </span>
      {action ?? <Xp value={xp} className={over ? "opacity-50" : ""} />}
    </li>
  );
}

const PERIODS: { id: Period; label: string }[] = [
  { id: "all", label: "Всё время" },
  { id: "week", label: "Неделя" },
  { id: "day", label: "Сегодня" },
];

function Rating() {
  const [period, setPeriod] = useState<Period>("all");
  const [top, setTop] = useState<{ period: Period; data: Top | null } | null>(null);
  const [card, setCard] = useState<string | null>(null);
  useEffect(() => {
    let over = false;
    tmaFetch(`/api/game/top?period=${period}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((data) => !over && setTop({ period, data }));
    return () => {
      over = true;
    };
  }, [period]);
  const data = top?.period === period ? top.data : undefined;
  const me = data?.me;
  return (
    <div className="space-y-4">
      <div role="group" aria-label="За какое время" className="flex gap-2">
        {PERIODS.map((p) => (
          <button key={p.id} type="button" aria-pressed={period === p.id} onClick={() => setPeriod(p.id)} className={`press h-9 rounded-full px-3.5 text-[14px] ${period === p.id ? "bg-ivory/85 font-medium text-night" : "bg-ivory/10"}`}>
            {p.label}
          </button>
        ))}
      </div>
      {me && (
        <p className="rounded-2xl bg-gold/10 px-4 py-3 text-[15px] leading-snug">
          Вы на <b className="tabular-nums">{me.place}</b> месте.{" "}
          {me.next ? (
            <span className="text-soft">
              Впереди {me.next.nick}: чтобы обогнать, нужно ещё <span className="tabular-nums text-gold-light">{me.next.left}</span> опыта
            </span>
          ) : (
            <span className="text-soft">Выше никого нет!</span>
          )}
        </p>
      )}
      {data === undefined ? (
        <p className="py-10 text-center text-soft">Загрузка…</p>
      ) : !data ? (
        <p className="py-10 text-center text-soft">Нет соединения</p>
      ) : !data.rows.length ? (
        <p className="py-10 text-center text-soft">Пока никого. Станьте первым!</p>
      ) : (
        <ol className="overflow-hidden rounded-3xl bg-surface">
          {data.rows.map((r) => (
            <li key={r.place}>
              <button type="button" onClick={() => setCard(r.nick)} className={`flex min-h-13 w-full items-center gap-3 px-4 text-left active:bg-ivory/8 ${r.nick === me?.nick ? "bg-gold/10" : ""}`}>
                <span className={`w-7 shrink-0 text-center text-[16px] tabular-nums ${r.place <= 3 ? "font-semibold text-gold-light" : "text-soft"}`}>{r.place}</span>
                <span className="min-w-0 flex-1 truncate text-[16px]">{r.nick}</span>
                <span className="shrink-0 text-[13px] text-soft">ур. {r.level}</span>
                <span className="w-16 shrink-0 text-right text-[15px] tabular-nums">{r.xp}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
      {card && <PlayerWindow nick={card} onClose={() => setCard(null)} />}
    </div>
  );
}
