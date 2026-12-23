"use client";

import { useSyncExternalStore } from "react";
import { Music, Pause } from "lucide-react";
import { haptic } from "@/lib/telegram/webapp-client";

/**
 * Музыка одна на всё приложение: включённая на главной играет и в зале. Сама не включается — только кнопкой;
 * файл до первого нажатия не загружается. Свернули приложение — замолкает, вернулись — продолжает.
 */
let audio: HTMLAudioElement | null = null;
let on = false;
const watchers = new Set<() => void>();
const set = (next: boolean) => {
  on = next;
  watchers.forEach((w) => w());
};

const play = () =>
  audio?.play().catch((e: Error) => {
    if (e.name !== "AbortError") set(false); // запретил телефон или нет сети; Abort — мы сами успели нажать паузу
  });

function toggle() {
  haptic("tap");
  if (!audio) {
    audio = new Audio("/music/christmas.mp3");
    audio.loop = true;
    audio.volume = 0.7;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) audio?.pause();
      else if (on) play();
    });
  }
  set(!on);
  if (on) play();
  else audio.pause();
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
