"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DAILIES, EXTRA, isDaily, levelOf, pointsOf, SECRET, STORY, TEAM, titleOf, TRY_OUT, type Quest } from "@/lib/game/rules";
import { ERRANDS, quests } from "@/lib/game/errands";
import type { GameState, QuizCard, Reward } from "@/lib/game/service";
import { haptic, tmaFetch } from "@/lib/telegram/webapp-client";

export type News = { id: number; title: string; xp: number; level?: number };
export type QuizResult = { right: boolean; answer: number; ref: string };

const ERRORS: Record<string, string> = {
  nick_bad: "Ник: от 2 до 20 букв и цифр, без ругательств",
  nick_taken: "Такой ник уже есть. Придумайте другой",
  blocked: "Организатор закрыл вам вход в игру",
  not_member: "Зал открыт только участникам",
  membership_unavailable: "Не удалось проверить доступ. Попробуйте через минуту",
  rate_limited: "Слишком часто. Подождите минуту",
};
const NEWS_MS = 3600;
const NONE: News[] = [];
const QUESTS: readonly Quest[] = [...STORY, ...EXTRA, ...TEAM, ...SECRET, ...TRY_OUT, ...quests(ERRANDS)];

/** Что написать о награде: для дела — название задания, для пяти частей — сколько уже есть */
function newsTitle(rewards: Reward[], done: ReadonlySet<string>): string {
  const [first] = rewards;
  const [kind, a, b] = first.key.split(":");
  if (kind === "deed") {
    const quest = QUESTS.find((q) => (q.parts as readonly string[]).includes(a))!;
    const have = quest.parts.filter((p) => done.has(p)).length;
    return quest.parts.length > 1 && have < quest.parts.length ? `${quest.id === "star" ? "Часть звезды" : "Подарок"}: ${have} из ${quest.parts.length}` : quest.title;
  }
  if (kind === "day" && isDaily(b)) return DAILIES[b].title;
  if (kind === "visit") return "Награда за вход сегодня";
  return "Верный ответ";
}

/** Игра человека: ник, опыт, задания. Всё считает и хранит сервер, здесь только последнее известное состояние */
export function useGame(enabled: boolean, /** перед глазами меню входа: награда подождёт, пока человек войдёт */ hold = false) {
  const [state, setState] = useState<GameState | null>(null);
  const [news, setNews] = useState<News[]>([]);
  const nextId = useRef(0);
  const known = useRef<GameState | null>(null);

  const take = useCallback((next: GameState, rewards: Reward[] = []) => {
    const was = known.current?.player ? levelOf(known.current.player.xp).level : null;
    known.current = next;
    setState(next);
    const xp = rewards.reduce((s, r) => s + r.xp, 0);
    if (!xp || !next.player) return;
    const { level } = levelOf(next.player.xp);
    const id = ++nextId.current;
    haptic("success");
    setNews((all) => [...all.slice(-2), { id, title: newsTitle(rewards, new Set(next.done)), xp, ...(was !== null && level > was && { level }) }]);
  }, []);

  /** каким наградам время уже идёт */
  const timed = useRef(new Set<number>());
  useEffect(() => {
    if (hold) return;
    for (const { id } of news) {
      if (timed.current.has(id)) continue;
      timed.current.add(id);
      setTimeout(() => setNews((all) => all.filter((n) => n.id !== id)), NEWS_MS);
    }
  }, [news, hold]);

  const ask = useCallback(async <T,>(path: string, body?: unknown): Promise<{ ok: true; data: T } | { ok: false; code: string }> => {
    try {
      const r = await tmaFetch(path, body === undefined ? {} : { method: "POST", body: JSON.stringify(body) });
      const data = await r.json();
      return r.ok ? { ok: true, data } : { ok: false, code: String(data.error) };
    } catch {
      return { ok: false, code: "offline" };
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let over = false;
    void ask<GameState>("/api/game").then((r) => {
      if (!over && r.ok && !known.current) take(r.data);
    });
    return () => {
      over = true;
    };
  }, [enabled, ask, take]);

  /**
   * Сохранить ник и персонажа. null — всё хорошо, иначе что сказать человеку; без связи войти всё равно можно.
   * offered — ник предложили мы: если его только что занял тёзка, сразу берём следующий свободный.
   */
  const save = useCallback(
    async (nick: string, hero: string, offered = false): Promise<string | null> => {
      const send = (nick: string) => ask<{ rewards: Reward[]; state: GameState }>("/api/game", { nick, hero });
      let r = await send(nick);
      for (let i = 0; offered && !r.ok && r.code === "nick_taken" && i < 3; i++) {
        const fresh = await ask<GameState>("/api/game");
        if (!fresh.ok) break;
        r = await send(fresh.data.suggest);
      }
      if (r.ok) take(r.data.state, r.data.rewards);
      else if (r.code !== "offline") return ERRORS[r.code] ?? "Не получилось. Попробуйте ещё раз";
      return null;
    },
    [ask, take],
  );

  /** Дело сделано. Ответ — засчитал ли его сервер */
  const finish = useCallback(
    async (what: string): Promise<boolean> => {
      if (!known.current?.player) return false;
      const r = await ask<{ rewards: Reward[]; state: GameState }>("/api/game/deed", { what });
      if (r.ok) take(r.data.state, r.data.rewards);
      return r.ok;
    },
    [ask, take],
  );

  const question = useCallback(async () => {
    const r = await ask<{ question: QuizCard | null; again: boolean }>("/api/game/quiz");
    return r.ok ? r.data : null;
  }, [ask]);

  const answer = useCallback(
    async (id: string, option: number): Promise<QuizResult | null> => {
      const r = await ask<QuizResult & { rewards: Reward[]; state: GameState }>("/api/game/quiz", { id, option });
      if (!r.ok) return null;
      take(r.data.state, r.data.rewards);
      if (!r.data.right) haptic("error");
      return r.data;
    },
    [ask, take],
  );

  return useMemo(() => {
    const xp = state?.player?.xp ?? 0;
    const done = new Set<string>(state?.done);
    const at = levelOf(xp);
    return { state, player: state?.player ?? null, done, daily: new Set(state?.daily), xp, /** сколько баллов можно потратить */ points: pointsOf(xp, done), ...at, title: titleOf(at.level), news: hold ? NONE : news, save, finish, question, answer };
  }, [state, news, hold, save, finish, question, answer]);
}
export type Game = ReturnType<typeof useGame>;

/** Первый несделанный шаг истории */
export const nextStep = (game: Game): Quest | null => STORY.find((q) => !q.parts.every((p) => game.done.has(p))) ?? null;

/** Там, где игры нет: зал в админке */
export const NO_GAME: Game = { state: null, player: null, done: new Set(), daily: new Set(), xp: 0, points: 0, ...levelOf(0), title: "", news: [], save: async () => null, finish: async () => false, question: async () => null, answer: async () => null };
