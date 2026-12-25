"use client";

import { useSyncExternalStore } from "react";
import { Music, Pause } from "lucide-react";
import { haptic } from "@/lib/telegram/webapp-client";

/**
 * Музыка одна на всё приложение: играет и на главной, и в зале. Включается сама при входе; если телефон не даёт
 * звук без касания — с первым касанием экрана. Выключил человек — это запоминается, и сама она больше не включится.
 * Свернули приложение — замолкает, вернулись — продолжает.
 * На общей прогулке музыка одна на всех, как свет: кнопка включает и выключает её у каждого, и все слышат одно и то же место песни.
 * Кто выключил её у себя раньше, тому сама она и там не включится.
 */
const OFF_KEY = "musicOff";
let audio: HTMLAudioElement | null = null;
let on = false;
/** На общей прогулке: играет ли музыка в зале. null — человек слушает один */
let hall: boolean | null = null;
/** Сколько окон просят тишины */
let quiet = 0;
const watchers = new Set<() => void>();
const set = (next: boolean) => {
  on = next;
  watchers.forEach((w) => w());
};

function player() {
  if (audio) return audio;
  audio = new Audio("/music/christmas.mp3");
  audio.loop = true;
  audio.volume = 0.7;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) audio?.pause();
    else if (on && !quiet) audio?.play().then(align, () => set(false));
  });
  return audio;
}

/** Все слышат одно место песни: его даёт время на часах телефона, пересылать ничего не нужно */
const align = () => {
  const length = audio?.duration;
  if (hall === null || !audio || !length || !Number.isFinite(length)) return;
  const at = (Date.now() / 1000) % length;
  const off = Math.abs(at - audio.currentTime);
  if (Math.min(off, length - off) > 0.4) audio.currentTime = at;
};

/** Касания, после которых браузер разрешает звук */
const GESTURES = ["pointerup", "touchend", "click", "keydown"] as const;
const onGesture = (e: Event) => {
  // своё нажатие кнопка музыки обработает сама
  if (!(e.target instanceof Element && e.target.closest("[data-music]"))) start();
};
const forgetGestures = () => GESTURES.forEach((g) => window.removeEventListener(g, onGesture, true));

const start = () =>
  player()
    .play()
    .then(
      () => {
        forgetGestures();
        if (document.hidden || quiet) audio?.pause();
        else align();
        set(true);
      },
      () => {}, // пока нельзя: ждём касания
    );

const remember = (off: boolean) => {
  try {
    if (off) localStorage.setItem(OFF_KEY, "1");
    else localStorage.removeItem(OFF_KEY);
  } catch {}
};

const muted = () => {
  try {
    return !!localStorage.getItem(OFF_KEY);
  } catch {
    return false;
  }
};

/** Музыка зала: без числа — играет ли она (1 или 0); с числом — кто-то её включил или выключил */
export function hallMusic(next?: number): number {
  if (next !== undefined) {
    hall = next !== 0;
    if (!hall && on) {
      audio?.pause();
      set(false);
    } else if (hall && !on && !muted()) void start();
    else align();
  }
  return hall === false ? 0 : 1;
}
/** Вышел из общего зала: дальше человек слушает один */
export function leaveHallMusic() {
  const silent = hall === false;
  hall = null;
  if (silent && !on && !muted()) void start();
}

/** Включить при входе. Возвращает отмену ожидания касания */
export function autoplayMusic() {
  if (muted() || on) return;
  GESTURES.forEach((g) => window.addEventListener(g, onGesture, true));
  void start();
  return forgetGestures;
}

function toggle() {
  haptic("tap");
  forgetGestures();
  // в общем зале выключают музыку зала, а не свою: в другой раз она снова заиграет сама
  if (hall === null || !on) remember(on);
  if (hall !== null) hall = !on;
  if (!on) return void start();
  player().pause();
  set(false);
}

/** Пока человек играет на рояле, музыка молчит. Возвращает, как её вернуть. На iPhone громкость страницам не подчиняется, поэтому пауза */
export function quietMusic(): () => void {
  quiet++;
  audio?.pause();
  let back = false;
  return () => {
    if (back) return;
    back = true;
    if (!--quiet && on && !document.hidden) audio?.play().then(align, () => set(false));
  };
}

const watch = (w: () => void) => {
  watchers.add(w);
  return () => void watchers.delete(w);
};

/** Нажатие «музыка»: вид кнопки задаёт место, где она стоит */
export function useMusic() {
  const playing = useSyncExternalStore(watch, () => on, () => false);
  return { playing, toggle, label: playing ? "Выключить музыку" : "Включить музыку", Icon: playing ? Pause : Music };
}
