"use client";

import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import { quietMusic } from "@/components/app/music";
import { SecondaryButton } from "@/components/ui";
import { isBlack, KEYBOARD, MELODIES, roundsOf } from "@/lib/game/melodies";
import { plural } from "@/lib/time";
import { haptic } from "@/lib/telegram/webapp-client";
import { GameWindow } from "./window";

const BEAT = 0.42;
const HZ = (note: number) => 440 * 2 ** ((note - 69) / 12);
/** Обертоны рояля: громкость и как быстро гаснет каждый */
const PARTIALS = [[1, 0.6, 1.9], [2, 0.26, 1.2], [3, 0.13, 0.8], [4, 0.07, 0.55], [5.02, 0.035, 0.35]];

/** Звук ноты считается на месте: чужих записей нет */
function strike(audio: AudioContext, note: number, at = audio.currentTime) {
  const out = audio.createGain();
  out.gain.value = 0.34;
  out.connect(audio.destination);
  for (const [k, loud, fade] of PARTIALS) {
    const [o, g] = [audio.createOscillator(), audio.createGain()];
    o.frequency.value = HZ(note) * k;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(loud, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, at + fade);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + fade + 0.05);
  }
}

/** Рояль: можно просто играть или повторить мелодию. Она растёт: сначала четыре ноты, потом восемь, потом вся фраза */
export function PianoWindow({ tune, onDone, onClose }: { /** номер мелодии */ tune: number; onDone: () => void; onClose: () => void }) {
  const melody = MELODIES[tune % MELODIES.length];
  const rounds = roundsOf(melody);
  const [round, setRound] = useState(0);
  /** сколько нот этого захода уже повторено; null — человек просто играет */
  const [got, setGot] = useState<number | null>(null);
  const [lit, setLit] = useState<{ note: number; good: boolean } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [text, setText] = useState("Послушайте мелодию и повторите её");
  const audio = useRef<AudioContext | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (ms: number, f: () => void) => void timers.current.push(setTimeout(f, ms));

  useEffect(() => {
    const back = quietMusic();
    const waiting = timers.current;
    return () => {
      back();
      waiting.forEach(clearTimeout);
      void audio.current?.close();
      audio.current = null;
    };
  }, []);

  const sound = (note: number) => {
    audio.current ??= new AudioContext();
    if (audio.current.state === "suspended") void audio.current.resume();
    strike(audio.current, note);
  };
  const flash = (note: number, good: boolean, ms = 260) => {
    setLit({ note, good });
    later(ms, () => setLit((l) => (l?.note === note ? null : l)));
  };

  const demo = (n: number) => {
    timers.current.splice(0).forEach(clearTimeout);
    setPlaying(true);
    setGot(null);
    setText(`Слушайте: ${melody.title}`);
    let at = 250;
    for (const [note, beats] of melody.notes.slice(0, rounds[n])) {
      later(at, () => {
        sound(note);
        flash(note, true, Math.max(140, beats * BEAT * 1000 - 90));
      });
      at += beats * BEAT * 1000;
    }
    later(at + 150, () => {
      setPlaying(false);
      setGot(0);
      setText(`Ваша очередь: ${rounds[n]} ${plural(rounds[n], ["нота", "ноты", "нот"])}`);
    });
  };

  const press = (note: number) => {
    if (playing) return;
    haptic("tap");
    sound(note);
    if (got === null || round >= rounds.length) return flash(note, true);
    const right = melody.notes[got][0] === note;
    flash(note, right);
    if (!right) {
      haptic("error");
      setGot(0);
      return setText("Не та нота. Начните сначала или послушайте ещё раз");
    }
    if (got + 1 < rounds[round]) {
      setGot(got + 1);
      return setText(`Верно: ${got + 1} из ${rounds[round]}`);
    }
    setGot(null);
    setRound(round + 1);
    if (round + 1 === rounds.length) {
      setText(`Получилось! Это «${melody.title}»`);
      return onDone();
    }
    setText("Отлично! Теперь длиннее");
    later(900, () => demo(round + 1));
  };

  const whites = KEYBOARD.filter((n) => !isBlack(n));
  const over = round >= rounds.length;
  return (
    <GameWindow label="Рояль" title="Рояль" onClose={onClose} wide>
      <div className="flex items-center justify-between gap-3">
        <p role="status" className="text-[14px] leading-snug text-soft">
          {text}
        </p>
        <SecondaryButton
          className="h-11 shrink-0 px-4"
          disabled={playing}
          onClick={() => {
            if (over) setRound(0);
            demo(over ? 0 : round);
          }}
        >
          <Play size={16} aria-hidden /> {over ? "Ещё раз" : "Послушать"}
        </SecondaryButton>
      </div>
      <div aria-hidden className="mt-3 flex justify-center gap-1.5">
        {rounds.map((_, i) => (
          <span key={i} className={`h-1.5 w-8 rounded-full ${i < round ? "bg-gold" : "bg-ivory/15"}`} />
        ))}
      </div>
      <div role="group" aria-label="Клавиши" className="relative mt-3 flex h-44 touch-none select-none gap-0.5 short:h-36">
        {KEYBOARD.map((note) => {
          const black = isBlack(note);
          const at = whites.filter((w) => w < note).length;
          const on = lit?.note === note ? (lit.good ? "bg-gold!" : "bg-danger!") : "";
          return (
            <button
              key={note}
              type="button"
              data-note={note}
              aria-label={`${["До", "До-диез", "Ре", "Ре-диез", "Ми", "Фа", "Фа-диез", "Соль", "Соль-диез", "Ля", "Ля-диез", "Си"][note % 12]}${note >= 72 ? " второй октавы" : ""}`}
              onPointerDown={() => press(note)}
              onClick={(e) => e.detail === 0 && press(note)}
              style={black ? { left: `${(at / whites.length) * 100}%`, width: `${62 / whites.length}%` } : undefined}
              className={`transition-colors duration-100 ${black ? "absolute top-0 z-10 h-[60%] -translate-x-1/2 rounded-b-md bg-[#17130f]" : "h-full flex-1 rounded-b-lg bg-ivory"} ${on}`}
            />
          );
        })}
      </div>
    </GameWindow>
  );
}
