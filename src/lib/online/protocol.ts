import { GOLD, HEROES, type Hero } from "@/lib/heroes";

/**
 * Общая прогулка: что телефон и сервер (server/online/relay.mjs) пишут друг другу. Все числа целые, чтобы сообщения были короткими.
 * Телефон: ["t", пропуск, персонаж] — войти; ["s", состояние]; ["h", персонаж]; ["p", номер фразы]; ["m", текст]; ["l", ряд светильников, 1 или 0];
 * ["w", маска надетых вещей]; ["a", "ask", кого] — предложить обняться, ["a", "yes", кто звал] — согласиться.
 * ["o", кому, что] — подарить вещь (1, 2, 4) или сделать предложение (8), 0 — передумал; ["r", от кого, 1 или 0] — принять или нет.
 * Сервер: {hi, v, all} — кто уже в зале и что умеет сервер (v ≥ 2 — чат, 3 — жёлтый свитер «g» по пропуску, 4 — общий свет, вещи, объятия, персонажи c–f, 5 — подарки); {in}, {out} — вошёл, вышел;
 * {s: [[id, …состояние], …]}; {h}, {p}, {m}, {w} — [id, что]; {l} — какие ряды светильников горят; {a: [кто, "ask" | "hug", с кем]};
 * Общие вещи (версия 6), номера — в world.ts. Телефон: ["f", номер, значение] — дверь, свет комнаты, слайд; ["c", [[стул, x, z, высота, поворот, как упал], …]] — стулья сдвинуты или поставлены;
 * ["k", стул] — взял в руки (["k", стул, 1] — взял дядя Коля); ["y"] — могу вести дядю Колю; ["n", [дядя Коля, брат Анатолий]] — где они; ["q", кто из них, секунд] — его позвали.
 * Сервер: {f}, {c}, {k} — то же, но первым числом кто это сделал (без координат — стул на своём месте); {host} — чей телефон их ведёт; {n}, {q}. Своё эхо приходит и самому: порядок сервера у всех один.
 * {o: [кто, кому, что, 1 — дарит, 2 — принято, 0 — нет]}; {g} — расписка о подарке, её телефон относит на сайт.
 */
/** Самое длинное сообщение чата и пауза между своими сообщениями; сервер проверяет сам */
export const CHAT = { max: 200, pauseMs: 1500 } as const;
export const PHRASES = ["Привет!", "С Рождеством!", "Садитесь рядом", "Пойдёмте к сцене", "Помолимся вместе?", "Спасибо!", "Салам!"] as const;
/** Приветствие из круга действий — фраза, которую понимает и старый сервер */
export const SALAM = 6;

/** Где человек и в какой он позе. sit, low, pray, hold, kneel — от 0 до 1; seat — номер стула в SEATS или −1, out — насколько он отодвинут, м */
export type Pose = { x: number; z: number; feet: number; yaw: number; sit: number; low: number; pray: number; hold: number; kneel: number; air: boolean; seat: number; out: number };

/** Сервер прогулки принимает высоту не ниже −1 м, поэтому нижний этаж едет к нему на шесть метров выше: сцена и прыжок так высоко не достают */
const BELOW = 6;
export const up = (feet: number) => (feet < -0.9 ? feet + BELOW : feet);
export const down = (feet: number) => (feet > 2 ? feet - BELOW : feet);

/** За рулём: вместо номера стула идёт этот номер и номер машины. Сервер и старые телефоны видят просто сидящего */
export const DRIVER = 900;
/** Рядом с водителем: этот номер и номер машины */
export const PASSENGER = 950;

const cm = (v: number) => Math.round(v * 100);
const digit = (v: number) => Math.min(9, Math.max(0, Math.round(v * 9)));
/** пятая цифра позы: в воздухе ли человек (0 или 1) и насколько опустился на колени (четверти) */
const fifth = (p: Pose) => (p.air ? 1 : 0) + 2 * Math.min(4, Math.max(0, Math.round(p.kneel * 4)));

/** Время отправки и поза: восемь целых чисел, как их проверяет сервер */
/**
 * Дальше 30 м от зала сервер координаты не принимает. Поэтому вокруг лежат квадраты по 60 м: едут координаты внутри
 * квадрата, а номер квадрата прибавлен к повороту — он занимает только ±3,15 рад. Возле зала номер нулевой.
 */
const TILE = 60, TURN = 1000;
/** по шесть квадратов в каждую сторону — весь город; ряд квадратов — это ROW номеров */
const FAR = 6, ROW = 2 * FAR + 1;
const tileOf = (v: number) => Math.max(-FAR, Math.min(FAR, Math.round(v / TILE)));
const inside = (v: number) => Math.max(-TILE / 2, Math.min(TILE / 2, v - tileOf(v) * TILE));
/**
 * Кто не на стуле зала, у того поле out свободно: сервер его не трогает. 1 — ступни и правда выше двух метров (чердак), это не нижний этаж;
 * 2 — человек в саду за церковью, дальше границы сервера, и едет к нему на десять метров ближе.
 */
const HIGH = 1, GARDEN = 2, NEARER = 10;
export const pack = (at: number, p: Pose): number[] => {
  const loose = p.seat < 0;
  const garden = loose && p.z > 30 && p.z <= 40;
  const z = garden ? p.z - NEARER : p.z;
  return [
    Math.round(at), cm(inside(p.x)), cm(inside(z)), cm(up(p.feet)), cm(Math.atan2(Math.sin(p.yaw), Math.cos(p.yaw))) + TURN * (tileOf(p.x) + ROW * tileOf(z)),
    digit(p.sit) + digit(p.low) * 10 + digit(p.pray) * 100 + digit(p.hold) * 1000 + fifth(p) * 10000,
    p.seat, loose ? (p.feet > 2 ? HIGH : 0) + (garden ? GARDEN : 0) : cm(p.out),
  ];
};

export const unpack = ([at, x, z, feet, yaw, body, seat, out]: number[]): { at: number; pose: Pose } => {
  const part = (n: number) => (Math.floor(body / n) % 10) / 9;
  const top = Math.floor(body / 10000);
  const flags = seat < 0 ? out : 0;
  const tile = Math.round(yaw / TURN);
  const row = Math.round(tile / ROW);
  return { at, pose: { x: x / 100 + (tile - row * ROW) * TILE, z: z / 100 + row * TILE + (flags & GARDEN ? NEARER : 0), feet: flags & HIGH ? feet / 100 : down(feet / 100), yaw: (yaw - tile * TURN) / 100, sit: part(1), low: part(10), pray: part(100), hold: part(1000), kneel: Math.floor(top / 2) / 4, air: top % 2 === 1, seat, out: seat < 0 ? 0 : out / 100 } };
};

export type Card = [id: number, hero: Hero, /** у того, кто играет персонажа, — с его ролью (badge в game/npc.ts) */ name: string, state: number[] | null, wear?: number];
export type FromRelay = { hi?: number; v?: number; all?: Card[]; in?: Card; out?: number; s?: number[][]; h?: [number, Hero]; p?: [number, number]; m?: [number, string]; /** голос: кто, вид записи, base64 */ au?: [number, string, string]; l?: number[]; w?: [number, number]; a?: [number, "ask" | "hug", number]; o?: [number, number, number, 0 | 1 | 2]; g?: string } & News;
/** Перемены в общих вещах: первым числом — кто это сделал, стул в чужих руках приходит и тому, кому сервер отказал */
export type News = { f?: [who: number, key: number, value: number | null][]; c?: number[][]; k?: [who: number, chair: number][]; n?: number[][]; q?: [npc: number, secs: number]; host?: number; by?: number };
/** С какой версии сервера двери, стулья и свет общие */
export const SHARED = 6;
/** С этой версии сервер пересылает голос */
export const VOICED = 7;
/** Старый сервер знает только двоих персонажей: входим под похожим, новый называем после */
export const BASE_HERO: Record<Hero, "a" | "b"> = { a: "a", b: "b", c: "a", d: "b", e: "a", f: "b", g: "a" };
export const isHero = (v: unknown): v is Hero => HEROES.includes(v as (typeof HEROES)[number]) || v === GOLD;
