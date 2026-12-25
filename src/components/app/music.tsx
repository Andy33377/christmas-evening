"use client";

import { useSyncExternalStore } from "react";
import { Music, Pause } from "lucide-react";
import { haptic } from "@/lib/telegram/webapp-client";

/**
 * Музыка одна на всё приложение: играет и на главной, и в зале. Включается сама при входе; если телефон не даёт
 * звук без касания — с первым касанием экрана. Выключил человек — это запоминается, и сама она больше не включится.
 * Свернули приложение — замолкает, вернулись — продолжает.
 */
const OFF_KEY = "musicOff";
let audio: HTMLAudioElement | null = null;
let on = false;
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
    else if (on) audio?.play().catch(() => set(false));
  });
  return audio;
}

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
        if (document.hidden) audio?.pause();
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

/** Включить при входе. Возвращает отмену ожидания касания */
export function autoplayMusic() {
  try {
    if (localStorage.getItem(OFF_KEY)) return;
  } catch {}
  if (on) return;
  GESTURES.forEach((g) => window.addEventListener(g, onGesture, true));
  void start();
  return forgetGestures;
}

function toggle() {
  haptic("tap");
  forgetGestures();
  remember(on);
  if (!on) return void start();
  player().pause();
  set(false);
}

/** Пока человек играет на рояле, музыка молчит. Возвращает, как её вернуть. На iPhone громкость страницам не подчиняется, поэтому пауза */
export function quietMusic(): () => void {
  if (!on || !audio) return () => {};
  audio.pause();
  return () => void (on && !document.hidden && audio?.play().catch(() => set(false)));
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
