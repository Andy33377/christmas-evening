import { HEROES, type Hero } from "@/lib/walk";

/**
 * Общая прогулка: что телефон и сервер (server/online/relay.mjs) пишут друг другу. Все числа целые, чтобы сообщения были короткими.
 * Телефон: ["t", пропуск, персонаж] — войти; ["s", состояние]; ["h", персонаж]; ["p", номер фразы].
 * Сервер: {hi, all} — кто уже в зале; {in}, {out} — вошёл, вышел; {s: [[id, …состояние], …]}; {h}, {p} — [id, что].
 */
export const PHRASES = ["Привет!", "С Рождеством!", "Садитесь рядом", "Пойдёмте к сцене", "Помолимся вместе?", "Спасибо!"] as const;

/** Где человек и в какой он позе. sit, low, pray, hold — от 0 до 1; seat — номер стула в SEATS или −1, out — насколько он отодвинут, м */
export type Pose = { x: number; z: number; feet: number; yaw: number; sit: number; low: number; pray: number; hold: number; air: boolean; seat: number; out: number };

const cm = (v: number) => Math.round(v * 100);
const digit = (v: number) => Math.min(9, Math.max(0, Math.round(v * 9)));

/** Время отправки и поза: восемь целых чисел, как их проверяет сервер */
export const pack = (at: number, p: Pose): number[] => [
  Math.round(at), cm(p.x), cm(p.z), cm(p.feet), cm(Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw))),
  digit(p.sit) + digit(p.low) * 10 + digit(p.pray) * 100 + digit(p.hold) * 1000 + (p.air ? 10000 : 0),
  p.seat, cm(p.out),
];

export const unpack = ([at, x, z, feet, yaw, body, seat, out]: number[]): { at: number; pose: Pose } => {
  const part = (n: number) => (Math.floor(body / n) % 10) / 9;
  return { at, pose: { x: x / 100, z: z / 100, feet: feet / 100, yaw: yaw / 100, sit: part(1), low: part(10), pray: part(100), hold: part(1000), air: body >= 10000, seat, out: out / 100 } };
};

export type Card = [id: number, hero: Hero, name: string, state: number[] | null];
export type FromRelay = { hi?: number; all?: Card[]; in?: Card; out?: number; s?: number[][]; h?: [number, Hero]; p?: [number, number] };
export const isHero = (v: unknown): v is Hero => HEROES.includes(v as Hero);
