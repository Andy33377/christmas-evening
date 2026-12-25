"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Gift, Hand, ListOrdered, Music2, Presentation, Puzzle, Sparkles, Star, type LucideIcon } from "lucide-react";
import { BEFORE_FINAL, dailiesFor, GIFTS, isDaily, seedOf, STAR_PARTS, type Deed } from "@/lib/game/rules";
import { MANGER, STAR_VERSE } from "@/lib/game/scripture";
import { isPart, MIRROR, nextGift, RACE, STAR_AT, thingsFor, type ThingId } from "@/lib/game/things";
import { haptic } from "@/lib/telegram/webapp-client";
import { floorAt, sight, type Spot } from "@/lib/walk";
import type { HallThings } from "../hall-things";
import { OrderWindow, PuzzleWindow } from "./arrange";
import { PianoWindow } from "./piano";
import { BibleWindow, GiftWindow, VerseWindow } from "./reader";
import type { Game } from "./use-game";

type Window = { kind: "piano" | "bible" | "verse" | "order" | "manger" | "star" } | { kind: "gift"; gift: Deed };
const after = (seconds: number) => performance.now() + seconds * 1000;
const secondsTo = (at: number) => Math.max(0, Math.ceil((at - performance.now()) / 1000));
/** Пять слайдов: посмотреть надо все */
const SLIDES = 5;
const LOST_NET = "Нет связи, поэтому не засчитано. Попробуйте ещё раз";

const ICONS: Partial<Record<ThingId, LucideIcon>> = { piano: Music2, bible: BookOpen, verse: Puzzle, order: ListOrdered, slides: Presentation, lights: Sparkles, gifts: Gift, lost: Hand };

/**
 * Что происходит с вещами зала: кто-то взял часть звезды, открыл книгу, начал игру на время. Засчитывает всё сервер (use-game),
 * здесь только порядок действий. hall — предметы сцены, draw — нарисовать кадр, note — короткое сообщение человеку.
 */
export function usePlay({ game, hall, draw, note }: { game: Game; hall: () => HallThings | undefined; draw: () => void; note: (text: string) => void }) {
  const [open, setOpen] = useState<Window | null>(null);
  /** взято только что: сервер ещё не ответил */
  const [taken, setTaken] = useState<ReadonlySet<ThingId>>(new Set());
  const [race, setRace] = useState<{ until: number; left: number } | null>(null);
  const bells = useRef<Set<number> | null>(null);
  const slides = useRef(1);
  /** все подарки открыты: стихи показываем по кругу */
  const again = useRef(0);
  const asked = useRef(new Set<string>());

  const { done, daily, state, player, finish } = game;
  const day = state?.day ?? "";
  const today = day ? dailiesFor(day) : [];
  const wanted = (what: string) => isDaily(what) && today.includes(what) && !daily.has(what);
  const canHang = !!player && !done.has("final") && BEFORE_FINAL.every((d) => done.has(d));

  /** Сообщить серверу, если за это ещё есть награда. false — не вышло */
  const did = async (what: string): Promise<boolean> => {
    if (!player || (!wanted(what) && done.has(what))) return true;
    if (await finish(what)) return true;
    note(LOST_NET);
    return false;
  };

  const here = (id: ThingId): boolean => (isPart(id) ? !!player && !done.has(id) && !taken.has(id) : id === "lost" ? !!player && wanted("lost") && !taken.has(id) : true);
  const burst = (id: ThingId, big?: boolean) => {
    const t = thingsFor(day).find((x) => x.id === id)!;
    hall()?.burst(big ? STAR_AT : { x: t.x, y: id === "lost" ? floorAt(t) + 0.2 : t.y, z: t.z }, big);
    draw();
  };

  const take = async (id: ThingId) => {
    burst(id);
    setTaken((all) => new Set(all).add(id));
    const ok = await did(id);
    if (!ok) setTaken((all) => new Set([...all].filter((x) => x !== id)));
  };

  /** Человек дотронулся до вещи */
  const use = (id: ThingId) => {
    haptic("select");
    if (isPart(id) || id === "lost") return void take(id);
    if (id === "slides") {
      hall()?.nextSlide();
      draw();
      if (++slides.current >= SLIDES) void did("slides");
      return;
    }
    if (id === "lights") {
      const on = hall()?.toggleLights();
      draw();
      if (on) void did("lights");
      return;
    }
    if (id === "gifts") {
      const next = nextGift(done);
      setOpen({ kind: "gift", gift: next ?? GIFTS[again.current++ % GIFTS.length] });
      if (next) void did(next);
      return burst("gifts");
    }
    if (id === "manger") {
      if (!canHang) {
        setOpen({ kind: "manger" });
        return void did("manger");
      }
      return void did("final").then((ok) => {
        if (!ok) return;
        burst("manger", true);
        setTimeout(() => setOpen({ kind: "star" }), 1600);
      });
    }
    setOpen({ kind: id });
  };

  const stopRace = useCallback(() => {
    bells.current = null;
    hall()?.bells(null);
    setRace(null);
    draw();
  }, [hall, draw]);
  const startRace = () => {
    bells.current = new Set(RACE.bells.keys());
    hall()?.bells(bells.current);
    setRace({ until: after(RACE.seconds), left: RACE.bells.length });
    draw();
  };
  const raceOver = () => {
    const got = RACE.bells.length - (bells.current?.size ?? 0);
    stopRace();
    haptic("error");
    note(`Время вышло: ${got} из ${RACE.bells.length}. Попробуйте ещё раз`);
  };

  /** Человек прошёл мимо: собираются бубенцы и находится зеркало */
  const passing = (at: Spot, yaw: number) => {
    const left = bells.current;
    if (left)
      for (const i of left) {
        const b = RACE.bells[i];
        if (Math.hypot(b.x - at.x, b.z - at.z) > RACE.reach) continue;
        left.delete(i);
        haptic("select");
        hall()?.burst({ x: b.x, y: floorAt(b) + RACE.y, z: b.z });
        setRace((r) => r && { ...r, left: left.size });
        if (left.size) continue;
        const spare = secondsTo(race?.until ?? 0);
        stopRace();
        note(`Все бубенцы собраны! Оставалось ${spare} с`);
        void did("race");
      }
    if (player && !done.has("mirror") && !asked.current.has("mirror")) {
      const { far, ahead } = sight(MIRROR, at, yaw);
      if (far < 1.7 && ahead > 0.8) {
        asked.current.add("mirror");
        void did("mirror").then((ok) => !ok && asked.current.delete("mirror"));
      }
    }
  };
  const dark = () => void did("dark");

  // что видно в зале, зависит от сделанного
  const parts = STAR_PARTS.filter(here).join();
  const lost = here("lost") ? day : null;
  const star = done.has("final");
  const show = useCallback(() => {
    hall()?.show({ parts: parts ? parts.split(",") : [], lost, star });
    draw();
  }, [hall, draw, parts, lost, star]);
  useEffect(show, [show]);

  const label = (id: ThingId): string => (id === "manger" && canHang ? "Повесить звезду" : isPart(id) ? "Взять звезду" : id === "lost" ? "Поднять варежку" : thingsFor(day).find((t) => t.id === id)!.label);
  const close = () => setOpen(null);
  const reset = useCallback(() => {
    setOpen(null);
    setTaken(new Set());
    bells.current = null;
    setRace(null);
  }, []);

  const window = open && (
    <>
      {open.kind === "bible" && <BibleWindow onRead={() => void did("bible")} onClose={close} />}
      {open.kind === "piano" && <PianoWindow tune={done.has("piano") ? 1 + (seedOf(day) % 2) : 0} onDone={() => void did("piano")} onClose={close} />}
      {open.kind === "verse" && <PuzzleWindow onDone={() => void did("verse")} onClose={close} />}
      {open.kind === "order" && <OrderWindow onDone={() => void did("order")} onClose={close} />}
      {open.kind === "gift" && <GiftWindow gift={open.gift} onClose={close} />}
      {open.kind === "manger" && <VerseWindow label="Ясли" title="Ясли" text={MANGER.text} reference={MANGER.ref} note={done.has("final") ? undefined : "Когда все шаги истории будут готовы, здесь можно повесить звезду."} onClose={close} />}
      {open.kind === "star" && <VerseWindow label="Звезда" title="Церковь готова к Рождеству!" text={STAR_VERSE.text} reference={STAR_VERSE.ref} note="Звезда останется над яслями: вы увидите её каждый раз, когда войдёте в зал." onClose={close} />}
    </>
  );

  return { day, here, use, passing, dark, label, icon: (id: ThingId) => ICONS[id] ?? Star, window, open: !!open, race, startRace, raceOver, reset };
}
export type Play = ReturnType<typeof usePlay>;

/** Сколько осталось времени и бубенцов */
export function RaceBar({ race, onOver }: { race: { until: number; left: number }; onOver: () => void }) {
  const [rest, setRest] = useState<number>(RACE.seconds);
  const over = useRef(onOver);
  useEffect(() => {
    over.current = onOver;
  });
  useEffect(() => {
    const t = setInterval(() => {
      const s = secondsTo(race.until);
      setRest(s);
      if (s <= 0) {
        clearInterval(t);
        over.current();
      }
    }, 200);
    return () => clearInterval(t);
  }, [race.until]);
  return (
    <p role="timer" aria-label="Бубенцы на время" className={`fade pointer-events-none fixed inset-x-6 top-[calc(var(--safe-top)+68px)] z-20 mx-auto flex w-fit items-center gap-3 rounded-2xl bg-night/85 px-4 py-2 text-[15px] tabular-nums text-ivory ${rest <= 10 ? "text-[#f3b4b4]" : ""}`}>
      <span className="font-semibold">0:{String(rest).padStart(2, "0")}</span>
      <span className="text-soft">Бубенцы: {RACE.bells.length - race.left} из {RACE.bells.length}</span>
    </p>
  );
}

const SHOW_MS = 7000;
/** Что делать дальше: появляется после подсказки об управлении и каждый раз, когда шаг истории сделан */
export function Objective({ title, hint, first }: { title: string; hint: string; /** через сколько показать, мс */ first: number }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const show = setTimeout(() => setOn(true), first);
    const hide = setTimeout(() => setOn(false), first + SHOW_MS);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
    };
  }, [first]);
  if (!on) return null;
  return (
    <p role="note" className="fade pointer-events-none fixed inset-x-6 top-[calc(var(--safe-top)+68px)] z-10 mx-auto w-fit max-w-sm rounded-2xl bg-night/80 px-4 py-2 text-center text-[14px] leading-snug text-ivory">
      <b className="font-medium text-gold-light">{title}</b>
      <span className="block text-[13px] text-ivory/80">{hint}</span>
    </p>
  );
}
