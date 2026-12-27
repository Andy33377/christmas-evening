"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Camera, Gift, Hand, ListOrdered, Music2, Presentation, Puzzle, Sparkles, Star, type LucideIcon } from "lucide-react";
import { BEFORE_FINAL, dailiesFor, GIFTS, isDaily, seedOf, STAR_PARTS, type Deed } from "@/lib/game/rules";
import { RUSH, TOGETHER, togetherNow, type Guest } from "@/lib/game/together";
import { MANGER, STAR_VERSE } from "@/lib/game/scripture";
import { isPart, MIRROR, nextGift, RACE, STAR_AT, thingsFor, type ThingId } from "@/lib/game/things";
import type { Hero } from "@/lib/heroes";
import { haptic } from "@/lib/telegram/webapp-client";
import type { Studio } from "@/lib/game/errands";
import { floorAt, sight, type Spot } from "@/lib/walk";
import type { Clip } from "../camcorder";
import type { HallThings } from "../hall-things";
import { OrderWindow, PuzzleWindow } from "./arrange";
import { PianoWindow } from "./piano";
import { ChromaWindow } from "./chroma";
import { MontageWindow } from "./montage";
import { BibleWindow, GiftWindow, VerseWindow } from "./reader";
import { ScriptWindow } from "./script";
import type { Game } from "./use-game";

type Window = { kind: "piano" | "bible" | "verse" | "order" | "manger" | "star" } | { kind: "gift"; gift: Deed } | { kind: Studio; done: () => void };
/** Миллисекунд с этого времени */
const passed = (from: number) => performance.now() - from;
const after = (seconds: number) => performance.now() + seconds * 1000;
const secondsTo = (at: number) => Math.max(0, Math.ceil((at - performance.now()) / 1000));
/** Пять слайдов: посмотреть надо все */
const SLIDES = 5;
const LOST_NET = "Нет связи, поэтому не засчитано. Попробуйте ещё раз";

const ICONS: Partial<Record<ThingId, LucideIcon>> = { piano: Music2, bible: BookOpen, verse: Puzzle, order: ListOrdered, slides: Presentation, lights: Sparkles, gifts: Gift, lost: Hand, photo: Camera };

/**
 * Что происходит с вещами зала: кто-то взял часть звезды, открыл книгу, начал игру на время. Засчитывает всё сервер (use-game),
 * здесь только порядок действий. hall — предметы сцены, draw — нарисовать кадр, note — короткое сообщение человеку.
 */
export function usePlay({ game, hall, draw, note, flag, clips, onPhoto }: { /** человек подошёл к фотозоне и нажал «Фото» */ onPhoto: () => void; /** что человек снял камерой студии */ clips: readonly Clip[]; game: Game; hall: () => HallThings | undefined; draw: () => void; note: (text: string) => void; /** общая вещь на сервере прогулки; false — связи нет или человек в зале один */ flag: (key: number, value: number) => boolean }) {
  const [open, setOpen] = useState<Window | null>(null);
  /** взято только что: сервер ещё не ответил */
  const [taken, setTaken] = useState<ReadonlySet<ThingId>>(new Set());
  const [race, setRace] = useState<{ until: number; left: number; team: boolean } | null>(null);
  const bells = useRef<Set<number> | null>(null);
  /** бубенцы командой: какие я уже отметил у себя, сколько собрал сам и номер игры */
  const team = useRef<{ sent: Set<number>; mine: number; until: number } | null>(null);
  const rushes = useRef(0);
  /** с какого времени человек молится или сидит вместе с другими */
  const since = useRef(new Map<Deed, number>());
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
    if (id === "photo") return onPhoto();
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
    bells.current = team.current = null;
    hall()?.bells(null);
    setRace(null);
    draw();
  }, [hall, draw]);
  const begin = (seconds: number, together: boolean) => {
    const until = after(seconds);
    bells.current = new Set(RACE.bells.keys());
    team.current = together ? { sent: new Set(), mine: 0, until } : null;
    hall()?.bells(bells.current);
    setRace({ until, left: RACE.bells.length, team: together });
    draw();
  };
  const startRace = () => begin(RACE.seconds, false);
  /** Начать командой: бубенцы появятся у всех, когда сервер разошлёт это каждому */
  const startRush = () => {
    if (team.current) return note("Игра уже идёт");
    for (const i of RACE.bells.keys()) if (!flag(RUSH.bell + i, 0)) return note("Для этого в зале нужен ещё кто-нибудь");
    flag(RUSH.start, (rushes.current % 99) + 1);
  };
  /** Сервер разослал: игра началась или кто-то взял бубенец. Своё тоже приходит отсюда, поэтому у всех одно и то же */
  const rush = (key: number, value: number | null, mine: boolean) => {
    if (key === RUSH.start) {
      if (value) rushes.current = value;
      // кто в это время играет один или читает, тому не мешаем
      if (!value || bells.current || open || !player) return;
      begin(RUSH.seconds, true);
      haptic("success");
      return note("Бубенцы командой: соберите вместе за 30 секунд!");
    }
    const [i, t] = [key - RUSH.bell, team.current];
    if (!t || !RACE.bells[i]) return;
    if (value !== 1) return void t.sent.delete(i);
    if (mine) t.mine++;
    if (!bells.current?.delete(i)) return;
    burstBell(i);
    if (bells.current.size) return;
    const helped = t.mine > 0;
    stopRace();
    note("Все бубенцы собраны вместе!");
    if (helped) void did("tbells");
  };
  const burstBell = (i: number) => {
    const b = RACE.bells[i];
    hall()?.burst({ x: b.x, y: floorAt(b) + RACE.y, z: b.z });
    setRace((r) => r && { ...r, left: bells.current?.size ?? 0 });
    draw();
  };
  /** Раз в полсекунды: кто рядом молится и кто сидит за тем же столом */
  const together = (me: Guest, others: readonly Guest[]) => {
    const doing = player ? togetherNow(me, others).filter((d) => !done.has(d)) : [];
    for (const d of since.current.keys()) if (!doing.includes(d)) since.current.delete(d);
    for (const d of doing) {
      const from = since.current.get(d) ?? after(0);
      since.current.set(d, from);
      if (passed(from) < TOGETHER.holdMs) continue;
      since.current.set(d, Infinity); // отправлено; не вышло — попробуем, когда соберутся снова
      void did(d);
    }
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
        const t = team.current;
        if (t) {
          if (t.sent.has(i)) continue;
          t.sent.add(i);
          haptic("select");
          if (!flag(RUSH.bell + i, 1)) rush(RUSH.bell + i, 1, true); // остался один: доигрывает сам
          if (!bells.current) break;
          continue;
        }
        left.delete(i);
        haptic("select");
        burstBell(i);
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
  /** Человек попробовал, что умеет прогулка. Зовут каждый кадр, на сервер уходит один раз */
  const tried = (what: Deed | null) => {
    if (!what || !player || done.has(what) || asked.current.has(what)) return;
    asked.current.add(what);
    void did(what).then((ok) => !ok && setTimeout(() => asked.current.delete(what), 15_000));
  };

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
    bells.current = team.current = null;
    since.current.clear();
    setRace(null);
  }, []);

  const window = open && (
    <>
      {open.kind === "bible" && <BibleWindow onRead={() => void did("bible")} onClose={close} />}
      {open.kind === "piano" && <PianoWindow tune={done.has("piano") ? 1 + (seedOf(day) % 2) : 0} onDone={() => void did("piano")} onClose={close} />}
      {open.kind === "verse" && <PuzzleWindow onDone={() => void did("verse")} onClose={close} />}
      {open.kind === "order" && <OrderWindow onDone={() => void did("order")} onClose={close} />}
      {open.kind === "montage" && <MontageWindow clips={clips} onDone={open.done} onClose={close} />}
      {open.kind === "script" && <ScriptWindow onDone={open.done} onClose={close} />}
      {open.kind === "chroma" && <ChromaWindow hero={state?.npc ?? (player?.hero as Hero) ?? "a"} onDone={open.done} onClose={close} />}
      {open.kind === "gift" && <GiftWindow gift={open.gift} onClose={close} />}
      {open.kind === "manger" && <VerseWindow label="Ясли" title="Ясли" text={MANGER.text} reference={MANGER.ref} note={done.has("final") ? undefined : "Когда все шаги истории будут готовы, здесь можно повесить звезду."} onClose={close} />}
      {open.kind === "star" && <VerseWindow label="Звезда" title="Церковь готова к Рождеству!" text={STAR_VERSE.text} reference={STAR_VERSE.ref} note="Звезда останется над яслями: вы увидите её каждый раз, когда войдёте в зал." onClose={close} />}
    </>
  );

  return { day, here, use, did, tried, passing, dark, label, icon: (id: ThingId) => ICONS[id] ?? Star, window, open: !!open, studio: (kind: Studio, done: () => void) => setOpen({ kind, done }), race, startRace, startRush, rush, together, raceOver, show, reset };
}
export type Play = ReturnType<typeof usePlay>;

/** Сколько осталось времени и бубенцов */
export function RaceBar({ race, onOver }: { race: { until: number; left: number; team: boolean }; onOver: () => void }) {
  const [rest, setRest] = useState<number>(race.team ? RUSH.seconds : RACE.seconds);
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
      <span className="text-soft">{race.team ? "Вместе" : "Бубенцы"}: {RACE.bells.length - race.left} из {RACE.bells.length}</span>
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
