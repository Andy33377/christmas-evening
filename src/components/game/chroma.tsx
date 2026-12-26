"use client";

import { useState } from "react";
import type { Look } from "@/lib/game/npc";
import { BACKDROPS, SCENES, type Backdrop } from "@/lib/game/studio";
import { PrimaryButton } from "@/components/ui";
import { haptic } from "@/lib/telegram/webapp-client";
import { play } from "../sounds";
import { GameWindow } from "./window";

const dots = (n: number, h: number) => Array.from({ length: n }, (_, i) => [(i * 0.7549 % 1) * 320, (i * 0.5698 % 1) * h, 0.6 + ((i * 7) % 5) * 0.25] as const);
const Star = ({ x, y }: { x: number; y: number }) => <path d={`M${x} ${y - 15}l3 12 12 3-12 3-3 15-3-15-12-3 12-3z`} fill="#ffe9a8" />;

/** Фоны нарисованы здесь же: четыре простые картинки */
function Scene({ back }: { back: Backdrop | null }) {
  const box = { viewBox: "0 0 320 180", preserveAspectRatio: "xMidYMid slice", className: "absolute inset-0 h-full w-full", "aria-hidden": true } as const;
  if (!back) return <div className="absolute inset-0 bg-[#2faa4c]" />;
  if (back === "field")
    return (
      <svg {...box}>
        <rect width="320" height="180" fill="#14213f" />
        {dots(40, 110).map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill="#f4ecd2" />)}
        <Star x={236} y={42} />
        <path d="M0 128q80-34 160-8t160-14v74H0z" fill="#20382c" />
        <path d="M0 150q90-22 180-4t140-6v40H0z" fill="#172a21" />
        {[[40, 146], [70, 154], [268, 148], [292, 158]].map(([x, y]) => (
          <g key={x}>
            <ellipse cx={x} cy={y} rx="11" ry="7" fill="#e9e3d3" />
            <circle cx={x + 11} cy={y - 3} r="4" fill="#4a4036" />
          </g>
        ))}
      </svg>
    );
  if (back === "desert")
    return (
      <svg {...box}>
        <rect width="320" height="180" fill="#3c2f5c" />
        <rect y="70" width="320" height="60" fill="#b5637a" opacity="0.55" />
        <Star x={70} y={36} />
        <path d="M0 132q70-46 150-10t170-26v84H0z" fill="#c48a4e" />
        <path d="M0 156q100-30 190-6t130-10v40H0z" fill="#a66f3b" />
        <path d="M252 122q2-12 8-12t7 7q5-9 10 0l7-12 6 2-7 15v18h-3v-14h-17v14h-3v-14z" fill="#4a3021" />
      </svg>
    );
  if (back === "street")
    return (
      <svg {...box}>
        <rect width="320" height="180" fill="#223552" />
        {[[0, 70, 62], [66, 50, 54], [204, 58, 58], [266, 40, 60]].map(([x, y, w], i) => (
          <g key={x}>
            <rect x={x} y={y} width={w} height="110" fill={["#5d4a48", "#3f4c62", "#6a5748", "#46506a"][i]} />
            <rect x={x - 2} y={y - 5} width={w + 4} height="7" rx="3" fill="#eef2f8" />
            {[0, 1, 2, 3].map((k) => <rect key={k} x={x + 9 + (k % 2) * 24} y={y + 14 + Math.floor(k / 2) * 28} width="13" height="17" fill="#ffd27a" />)}
          </g>
        ))}
        <path d="M0 150q160-14 320 0v30H0z" fill="#eef2f8" />
        {dots(46, 180).map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r + 0.7} fill="#fff" opacity="0.85" />)}
      </svg>
    );
  return (
    <svg {...box}>
      <rect width="320" height="180" fill="#0f5a78" />
      <path d="M40 0l-30 180h50L80 0zM180 0l-20 180h60L230 0z" fill="#3e8fa8" opacity="0.35" />
      {[[60, 50, "#f0a24a"], [250, 70, "#e9d15c"], [276, 38, "#e77a6c"]].map(([x, y, c]) => (
        <path key={x} d={`M${x} ${y}q12-10 24 0l9-7v14l-9-7q-12 10-24 0z`} fill={String(c)} />
      ))}
      <path d="M0 160q90-16 180-2t140-6v28H0z" fill="#d9bf86" />
      <path d="M30 164q-8-22 0-40M42 164q8-20 2-34M292 162q-8-24 2-46" stroke="#3f9a66" strokeWidth="5" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** Зелёный экран: Эдик описывает кадр, человек подбирает к нему фон */
export function ChromaWindow({ hero, onDone, onClose }: { hero: Look; onDone: () => void; onClose: () => void }) {
  const [n, setN] = useState(0);
  const [back, setBack] = useState<Backdrop | null>(null);
  const over = n === SCENES.length;
  const scene = SCENES[Math.min(n, SCENES.length - 1)];
  const right = !over && back === scene.back;
  const go = () => {
    if (n + 1 === SCENES.length) {
      play("clap");
      onDone();
    }
    setN(n + 1);
    if (n + 1 < SCENES.length) setBack(null);
  };
  return (
    <GameWindow label="Зелёный фон" title={over ? "Снято!" : `Кадр ${n + 1} из ${SCENES.length}`} onClose={onClose} wide footer={over ? <PrimaryButton onClick={onClose}>Готово</PrimaryButton> : right ? <PrimaryButton onClick={go}>Снято, дальше</PrimaryButton> : undefined}>
      <div className="short:grid short:grid-cols-2 short:gap-4">
        <div className="relative mx-auto aspect-video w-full max-w-md overflow-hidden rounded-2xl">
          <Scene back={back} />
          {/* eslint-disable-next-line @next/next/no-img-element -- портрет поверх фона, размеры задаёт рамка */}
          <img src={`/heroes/${hero}.webp`} alt="Вы в кадре" className="absolute inset-x-0 -bottom-[45%] mx-auto h-[140%] w-auto object-contain" />
        </div>
        <div>
          <p aria-live="polite" className="mt-3 text-center text-[15px] leading-snug text-balance short:mt-0">
            {over ? "Три кадра, и никуда не пришлось ехать" : right ? "Точно! Так и снимаем" : back ? "Не то место. Попробуйте другой фон" : `Эдик: ${scene.say}`}
          </p>
          {!over && !right && (
            <div className="mt-3 grid grid-cols-2 gap-2">
              {(Object.keys(BACKDROPS) as Backdrop[]).map((b) => (
                <button
                  key={b}
                  type="button"
                  aria-pressed={back === b}
                  onClick={() => {
                    haptic(b === scene.back ? "success" : "error");
                    setBack(b);
                  }}
                  className="press min-h-12 rounded-2xl bg-raised px-3 text-[15px]"
                >
                  {BACKDROPS[b]}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </GameWindow>
  );
}
