/**
 * Звуки прогулки: дверь хлопнула или щёлкнула замком, стул стукнул ножками, ладони хлопнули. Считаются на месте из шума, файлов нет.
 * Звучат только в ответ на действие самого человека или рядом с ним.
 */
export type Sound = "slam" | "latch" | "creak" | "chair" | "clap" | "bells" | "honk" | "sing" | "beep" | "shutter";

/** Из чего звук: удар (низкий тон, который падает), шум через фильтр, громкость и длина, с */
type Hit = { at?: number; tone?: [number, number]; noise?: number; q?: number; gain: number; len: number };
const HITS: Record<Sound, Hit[]> = {
  slam: [
    { tone: [128, 42], gain: 0.95, len: 0.28 },
    { noise: 520, q: 0.7, gain: 0.9, len: 0.14 },
    { noise: 2600, q: 0.6, gain: 0.34, len: 0.05 },
    { at: 0.05, noise: 210, q: 1.4, gain: 0.5, len: 0.5 }, // гул в коридоре
    { at: 0.09, noise: 1700, q: 5, gain: 0.16, len: 0.09 }, // дрожит замок
    { at: 0.15, noise: 1500, q: 6, gain: 0.09, len: 0.07 },
  ],
  latch: [
    { noise: 1900, q: 4, gain: 0.2, len: 0.03 },
    { at: 0.045, noise: 1250, q: 3, gain: 0.26, len: 0.05 },
    { at: 0.04, tone: [150, 80], gain: 0.14, len: 0.08 },
  ],
  creak: [{ noise: 900, q: 9, gain: 0.07, len: 0.3 }, { noise: 1450, q: 4, gain: 0.12, len: 0.035 }],
  chair: [
    { tone: [190, 90], gain: 0.4, len: 0.12 },
    { noise: 1100, q: 1.2, gain: 0.42, len: 0.07 },
    { at: 0.09, noise: 900, q: 1.5, gain: 0.2, len: 0.06 },
  ],
  // колокольчики после «да»
  bells: [[0, 1047], [0.16, 1319], [0.32, 1568], [0.5, 2093], [0.78, 1568], [0.94, 2093], [1.2, 2637]].flatMap(([at, f]) => [
    { at, tone: [f, f * 0.998] as [number, number], gain: 0.16, len: 1.1 },
    { at, tone: [f * 2.76, f * 2.75] as [number, number], gain: 0.05, len: 0.4 },
  ]),
  honk: [0, 0.3].flatMap((at) => [
    { at, tone: [415, 412] as [number, number], gain: 0.3, len: 0.24 },
    { at, tone: [523, 519] as [number, number], gain: 0.24, len: 0.24 },
  ]),
  // камера: запись пошла или остановлена
  beep: [{ tone: [1480, 1470], gain: 0.12, len: 0.09 }, { at: 0.02, noise: 2400, q: 3, gain: 0.12, len: 0.03 }],
  // затвор фотоаппарата
  shutter: [{ noise: 3200, q: 1.2, gain: 0.4, len: 0.03 }, { at: 0.07, noise: 2100, q: 1.4, gain: 0.34, len: 0.045 }],
  // «Тихая ночь», первая строка
  sing: [[0, 392], [0.42, 440], [0.56, 392], [0.84, 330], [1.5, 392], [1.92, 440], [2.06, 392], [2.34, 330]].flatMap(([at, f]) => [
    { at, tone: [f, f] as [number, number], gain: 0.22, len: 0.6 },
    { at, tone: [f * 2, f * 2] as [number, number], gain: 0.05, len: 0.4 },
  ]),
  clap: [
    { noise: 1350, q: 0.9, gain: 0.5, len: 0.045 },
    { tone: [240, 130], gain: 0.16, len: 0.06 },
  ],
};

let ctx: AudioContext | null = null;
let hiss: AudioBuffer | null = null;

/** Браузер разрешает звук только после касания: готовим его заранее */
export function readySounds() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  } catch {}
}

/** far — сколько метров до звука: дальше — тише и глуше */
export function play(sound: Sound, far = 0) {
  if (!ctx || ctx.state !== "running" || document.hidden) return;
  const loud = 0.75 / (1 + (far / 3.5) ** 2);
  if (loud < 0.02) return;
  if (!hiss) {
    hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  for (const h of HITS[sound]) {
    const t = ctx.currentTime + (h.at ?? 0);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(h.gain * loud, t + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + h.len);
    gain.connect(ctx.destination);
    if (h.tone) {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(h.tone[0], t);
      o.frequency.exponentialRampToValueAtTime(h.tone[1], t + h.len);
      o.connect(gain);
      o.start(t);
      o.stop(t + h.len + 0.02);
    } else {
      const s = ctx.createBufferSource();
      const f = ctx.createBiquadFilter();
      s.buffer = hiss;
      f.type = "bandpass";
      f.frequency.value = (h.noise ?? 1000) / (1 + far * 0.08);
      f.Q.value = h.q ?? 1;
      s.connect(f).connect(gain);
      s.start(t, Math.random() * 0.4, h.len + 0.02);
    }
  }
}

let motor: { pitch: OscillatorNode; low: OscillatorNode; tone: BiquadFilterNode; loud: GainNode } | null = null;
/** на какой передаче какая скорость, км/ч: при переключении обороты падают */
const GEARS = [0, 18, 36, 58, 82, 130];

/** Мотор своей машины: обороты по скорости, под газом — громче и звонче. null — заглушить */
export function engine(run: { speed: number; gas: number } | null) {
  if (!ctx || ctx.state !== "running") return;
  const t = ctx.currentTime;
  if (!run || document.hidden) {
    if (!motor) return;
    const { pitch, low, loud } = motor;
    loud.gain.setTargetAtTime(0, t, 0.08);
    pitch.stop(t + 0.5);
    low.stop(t + 0.5);
    motor = null;
    return;
  }
  if (!motor) {
    const [pitch, low] = [ctx.createOscillator(), ctx.createOscillator()];
    pitch.type = "sawtooth";
    low.type = "square";
    const tone = ctx.createBiquadFilter();
    tone.type = "lowpass";
    const loud = ctx.createGain();
    loud.gain.value = 0;
    pitch.connect(tone);
    low.connect(tone);
    tone.connect(loud).connect(ctx.destination);
    pitch.start();
    low.start();
    motor = { pitch, low, tone, loud };
  }
  const kmh = Math.abs(run.speed) * 3.6;
  const gear = Math.max(1, GEARS.findIndex((g) => kmh < g));
  const revs = Math.min(1, (kmh - GEARS[gear - 1]) / (GEARS[gear] - GEARS[gear - 1]));
  const hz = 42 + revs * 62 + gear * 7 + Math.abs(run.gas) * 6;
  motor.pitch.frequency.setTargetAtTime(hz, t, 0.07);
  motor.low.frequency.setTargetAtTime(hz / 2, t, 0.07);
  motor.tone.frequency.setTargetAtTime(260 + hz * 3 + Math.abs(run.gas) * 500, t, 0.1);
  motor.loud.gain.setTargetAtTime(0.07 + Math.abs(run.gas) * 0.06 + revs * 0.03, t, 0.1);
}
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => document.hidden && engine(null));
