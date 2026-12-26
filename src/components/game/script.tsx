"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Mic, Play } from "lucide-react";
import { heard, lineMs, LINES } from "@/lib/game/studio";
import { PrimaryButton, SecondaryButton } from "@/components/ui";
import { haptic } from "@/lib/telegram/webapp-client";
import { play } from "../sounds";
import { GameWindow } from "./window";

type Gear = { stream: MediaStream; ctx: AudioContext; ear: AnalyserNode };
/** Микрофон телефона. Голос никуда не уходит: по нему видно громкость и его можно послушать тут же */
async function openMic(): Promise<Gear | null> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new AudioContext();
    if (ctx.state === "suspended") await ctx.resume();
    const ear = ctx.createAnalyser();
    ear.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(ear);
    return { stream, ctx, ear };
  } catch {
    return null; // не разрешили или Telegram не умеет: сценку можно прочитать и без микрофона
  }
}
const closeMic = (g: Gear | null) => {
  g?.stream.getTracks().forEach((t) => t.stop());
  void g?.ctx.close().catch(() => {});
};

/** Сценка: Эдик показывает реплику, человек повторяет её в микрофон */
export function ScriptWindow({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const [n, setN] = useState(0);
  const [state, setState] = useState<"ready" | "wait" | "rec" | "quiet">("ready");
  const [part, setPart] = useState(0);
  const [level, setLevel] = useState(0);
  /** null — ещё не спрашивали */
  const [mic, setMic] = useState<boolean | null>(null);
  const [takes, setTakes] = useState<string[]>([]);
  const gear = useRef<Gear | null>(null);
  const frame = useRef(0);
  const gone = useRef(false);
  const urls = useRef<string[]>([]);
  const player = useRef<HTMLAudioElement | null>(null);
  const over = n === LINES.length;
  const line = LINES[Math.min(n, LINES.length - 1)];

  useEffect(() => {
    gone.current = false;
    const made = urls.current;
    return () => {
      gone.current = true;
      cancelAnimationFrame(frame.current);
      player.current?.pause();
      closeMic(gear.current);
      gear.current = null;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const next = () => {
    haptic("success");
    setState("ready");
    setPart(0);
    setN(n + 1);
    if (n + 1 < LINES.length) return;
    closeMic(gear.current);
    gear.current = null;
    play("clap");
    onDone();
  };
  const record = async (quietly = false) => {
    if (state === "wait" || state === "rec") return;
    setState("wait");
    if (!quietly && !gear.current && mic !== false) {
      const got = await openMic();
      if (gone.current) return closeMic(got);
      gear.current = got;
      setMic(!!got);
    }
    const g = quietly ? null : gear.current;
    let tape: MediaRecorder | null = null;
    const bits: Blob[] = [];
    if (g && typeof MediaRecorder !== "undefined")
      try {
        tape = new MediaRecorder(g.stream);
        tape.ondataavailable = (e) => void bits.push(e.data);
        tape.start();
      } catch {
        tape = null;
      }
    const wave = new Float32Array(1024);
    const levels: number[] = [];
    const from = performance.now();
    const long = lineMs(line.text);
    haptic("tap");
    setState("rec");
    const step = () => {
      const k = (performance.now() - from) / long;
      setPart(Math.min(1, k));
      if (g) {
        g.ear.getFloatTimeDomainData(wave);
        const loud = Math.sqrt(wave.reduce((s, v) => s + v * v, 0) / wave.length);
        levels.push(loud);
        setLevel(Math.min(1, loud * 7));
      }
      if (k < 1) {
        frame.current = requestAnimationFrame(step);
        return;
      }
      setLevel(0);
      const ok = !g || heard(levels);
      if (tape) {
        tape.onstop = () => {
          if (!ok || gone.current || !bits.length) return;
          const url = URL.createObjectURL(new Blob(bits, { type: tape!.mimeType }));
          urls.current.push(url);
          setTakes((all) => [...all, url]);
        };
        tape.stop();
      }
      if (ok) return next();
      haptic("error");
      setPart(0);
      setState("quiet");
    };
    frame.current = requestAnimationFrame(step);
  };
  const listen = (i = 0) => {
    if (!takes[i]) return;
    player.current?.pause();
    const a = (player.current = new Audio(takes[i]));
    a.onended = () => listen(i + 1);
    void a.play().catch(() => {});
  };

  const words = line.text.split(" ");
  const said = part * words.length;
  return (
    <GameWindow
      label="Сценка"
      title={over ? "Снято!" : `Реплика ${n + 1} из ${LINES.length}`}
      onClose={onClose}
      footer={
        over ? (
          <div className="space-y-2">
            {takes.length > 0 && (
              <SecondaryButton onClick={() => listen()}>
                <span className="flex items-center justify-center gap-2">
                  <Play aria-hidden size={18} /> Послушать себя
                </span>
              </SecondaryButton>
            )}
            <PrimaryButton onClick={onClose}>Готово</PrimaryButton>
          </div>
        ) : (
          <div className="space-y-2">
            <PrimaryButton disabled={state === "wait" || state === "rec"} onClick={() => void record()}>
              <span className="flex items-center justify-center gap-2">
                <Mic aria-hidden size={20} /> {state === "rec" ? "Говорите!" : state === "wait" ? "Включаем микрофон…" : state === "quiet" ? "Ещё дубль" : "Повторить в микрофон"}
              </span>
            </PrimaryButton>
            {state === "quiet" && <SecondaryButton onClick={() => void record(true)}>Записать без микрофона</SecondaryButton>}
          </div>
        )
      }
    >
      {over ? (
        <ul className="space-y-1.5">
          {LINES.map((l) => (
            <li key={l.text} className="flex items-center gap-3 rounded-2xl bg-surface px-3 py-2 text-[15px] leading-snug">
              <Check aria-hidden size={18} className="shrink-0 text-gold-light" />
              {l.text}
            </li>
          ))}
        </ul>
      ) : (
        <>
          <p className="text-center text-[14px] text-soft">
            Эдик: «{line.mood}, повтори за мной»
          </p>
          <p aria-label={line.text} className="mt-2 grid min-h-28 place-items-center rounded-2xl bg-surface px-4 py-4 text-center font-display text-[22px] leading-snug text-balance short:min-h-20">
            <span aria-hidden>
              {words.map((w, i) => (
                <span key={i} className={i < said ? "text-gold-light" : ""}>
                  {w}{" "}
                </span>
              ))}
            </span>
          </p>
          <div aria-hidden className="mx-auto mt-3 h-2 w-40 overflow-hidden rounded-full bg-ivory/12">
            <div className="h-full origin-left rounded-full bg-gold-light" style={{ transform: `scaleX(${level})` }} />
          </div>
          <p aria-live="polite" className="mt-3 text-center text-[13px] leading-snug text-soft">
            {state === "quiet" ? "Вас не слышно. Подойдите ближе и скажите погромче" : mic === false ? "Микрофон недоступен. Читайте вслух: слова побегут сами" : "Голос остаётся в телефоне и никуда не отправляется"}
          </p>
        </>
      )}
    </GameWindow>
  );
}
