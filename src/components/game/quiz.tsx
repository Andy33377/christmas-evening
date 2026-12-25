"use client";

import { useCallback, useEffect, useState } from "react";
import { PrimaryButton } from "@/components/ui";
import type { QuizCard } from "@/lib/game/service";
import { Xp } from "./bits";
import type { Game, QuizResult } from "./use-game";

const LEVEL = { 1: "Простой", 2: "Средний", 3: "Трудный" } as const;

/** Викторина: один вопрос за раз. Верный ответ знает только сервер, после ошибки вопрос возвращается завтра */
export function Quiz({ game }: { game: Game }) {
  const { question: ask, answer: send } = game;
  const [card, setCard] = useState<{ question: QuizCard | null; again: boolean } | "loading" | "offline">("loading");
  const [picked, setPicked] = useState<number | null>(null);
  const [result, setResult] = useState<QuizResult | null>(null);

  const load = useCallback(() => ask().then((next) => {
    setPicked(null);
    setResult(null);
    setCard(next ?? "offline");
  }), [ask]);
  useEffect(() => {
    void load();
  }, [load]);

  if (card === "loading") return <p className="py-14 text-center text-soft">Загрузка…</p>;
  if (card === "offline")
    return (
      <div className="space-y-4 py-10 text-center">
        <p className="text-soft">Нет соединения</p>
        <PrimaryButton onClick={load}>Попробовать ещё раз</PrimaryButton>
      </div>
    );
  const { question, again } = card;
  if (!question)
    return (
      <div className="py-12 text-center">
        <p className="font-display text-[20px]">{again ? "На сегодня всё" : "Вы ответили на все вопросы"}</p>
        <p className="mx-auto mt-2 max-w-xs text-[14px] leading-snug text-soft">{again ? "Вопросы, где вышла ошибка, вернутся завтра." : `Верных ответов: ${game.state?.quiz ?? 0}`}</p>
      </div>
    );

  const pick = async (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    const r = await send(question.id, i);
    if (r) setResult(r);
    else setCard("offline");
  };

  return (
    <div>
      <p className="flex items-center justify-between text-[13px] text-soft">
        <span>
          {LEVEL[question.level]} вопрос · осталось {question.left}
        </span>
        <Xp value={question.xp} />
      </p>
      <h3 className="mt-2 font-display text-[20px] leading-snug text-pretty">{question.text}</h3>
      <div className="mt-4 grid gap-2 short:grid-cols-2">
        {question.options.map((o, i) => {
          const tone = !result ? (picked === i ? "bg-ivory/20" : "bg-raised") : i === result.answer ? "bg-emerald text-ivory" : picked === i ? "bg-danger/30" : "bg-raised opacity-60";
          return (
            <button key={o} type="button" disabled={picked !== null} onClick={() => pick(i)} className={`press min-h-13 rounded-2xl px-4 py-2.5 text-left text-[16px] leading-snug ${tone}`}>
              {o}
            </button>
          );
        })}
      </div>
      {result && (
        <div className="fade mt-4 space-y-3">
          <p role="status" className="text-center text-[15px]">
            {result.right ? "Верно!" : "Не угадали. Вопрос вернётся завтра."} <span className="text-gold-light">{result.ref}</span>
          </p>
          <PrimaryButton onClick={load}>Следующий вопрос</PrimaryButton>
        </div>
      )}
    </div>
  );
}
