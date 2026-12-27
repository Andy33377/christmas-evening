/**
 * Правила игры в зале: уровни, задания, что есть каждый день. Общее для телефона и сервера.
 * Опыт начисляет только сервер и только один раз за каждый ключ, поэтому повторить награду нельзя.
 */

export const MAX_LEVEL = 100;
/** Сколько опыта от уровня до следующего: каждый следующий чуть труднее */
export const levelCost = (level: number) => 40 + (level - 1) * 10;

export type Level = { level: number; /** набрано на этом уровне и сколько нужно до следующего */ into: number; need: number };
export function levelOf(xp: number): Level {
  let [level, into] = [1, Math.max(0, xp)];
  while (level < MAX_LEVEL && into >= levelCost(level)) into -= levelCost(level++);
  return { level, into: level === MAX_LEVEL ? levelCost(level) : into, need: levelCost(level) };
}

const TITLES: [number, string][] = [
  [1, "Гость"],
  [3, "Путник"],
  [5, "Помощник пастуха"],
  [8, "Вестник"],
  [12, "Звездочёт"],
  [17, "Хранитель огоньков"],
  [25, "Хранитель света"],
  [40, "Мудрец с востока"],
  [60, "Наставник"],
  [100, "Легенда Рождества"],
];
export const titleOf = (level: number) => TITLES.findLast(([from]) => level >= from)![1];

/** Опыт за каждое дело в зале. Ключ — то, что телефон сообщает серверу */
export const DEEDS = {
  lights: 20,
  star1: 15, star2: 15, star3: 15, star4: 15, star5: 15,
  bible: 40,
  order: 40,
  piano: 50,
  final: 100,
  gift1: 10, gift2: 10, gift3: 10, gift4: 10, gift5: 10,
  verse: 40,
  race: 60,
  slides: 10,
  photo: 40,
  manger: 20,
  mirror: 15,
  dark: 15,
  tpray: 40,
  ttable: 40,
  tbells: 60,
  // на улице
  guest: 90, park: 80, trip: 50, taxi: 60, snow: 40, sand: 30, snowman: 40, birds: 25, sled: 25, lanterns: 35, poster: 30, flyers: 35, tea: 30, cleancar: 35, carols: 45,
  parcel: 35, wood: 35, water: 35, wallet: 30, bags: 35, trash: 40,
  sky: 15, bench: 10, gate: 10,
  // в саду за церковью
  gtree: 40, gfire: 35, gcocoa: 40, grink: 35, gslide: 30, gmaze: 50,
  // в церкви
  register: 10, tolya: 50, thanks: 20, candles: 30, songs: 30, toys: 25, jar: 40, coat: 20, mics: 20, teak: 30, pie: 30, attic: 45, tinsel: 40,
  // в студии Эдика
  report: 60, montage: 50, script: 50, chroma: 35,
  salamj: 15, cams: 15, knees: 15, lift: 10, tour: 60, meet: 30,
} as const;
export type Deed = keyof typeof DEEDS;
export const isDeed = (id: string): id is Deed => Object.hasOwn(DEEDS, id);

export const STAR_PARTS = ["star1", "star2", "star3", "star4", "star5"] as const satisfies readonly Deed[];
export const GIFTS = ["gift1", "gift2", "gift3", "gift4", "gift5"] as const satisfies readonly Deed[];

export type Quest = { id: string; title: string; hint: string; parts: readonly Deed[] };
/** Главная история: подготовить церковь к Рождеству. Последний шаг открывается, когда сделано остальное */
export const STORY: readonly Quest[] = [
  { id: "lights", title: "Зажгите ёлку", hint: "Ёлка на сцене слева от креста. Подойдите и включите праздничные огоньки", parts: ["lights"] },
  { id: "star", title: "Найдите пять частей звезды", hint: "Золотые осколки светятся: в зале, на сцене, в братской и в коридоре", parts: STAR_PARTS },
  { id: "bible", title: "Прочитайте о Рождестве", hint: "Книга на деревянном столе, на сцене справа", parts: ["bible"] },
  { id: "order", title: "Расставьте события по порядку", hint: "Экран на стене справа от сцены", parts: ["order"] },
  { id: "piano", title: "Сыграйте мелодию", hint: "Рояль на сцене слева: послушайте и повторите", parts: ["piano"] },
  { id: "final", title: "Повесьте звезду над яслями", hint: "Ясли стоят перед крестом", parts: ["final"] },
];
export const EXTRA: readonly Quest[] = [
  { id: "gifts", title: "Откройте подарки", hint: "Под ёлками справа от креста", parts: GIFTS },
  { id: "verse", title: "Соберите стих", hint: "Прозрачная кафедра в середине сцены", parts: ["verse"] },
  { id: "race", title: "Соберите бубенцы за минуту", hint: "Восемь бубенцов по всему залу. Начать можно отсюда", parts: ["race"] },
  { id: "slides", title: "Посмотрите слайды", hint: "Экран на стене слева от сцены", parts: ["slides"] },
  { id: "photo", title: "Сфотографируйтесь на память", hint: "Бордовая фотозона в коридоре, напротив зеркала в ёлках. Снимок придёт вам в чат с ботом", parts: ["photo"] },
];
/** Одному не сделать: засчитывается каждому, кто был рядом */
export const TEAM: readonly Quest[] = [
  { id: "tpray", title: "Помолитесь втроём", hint: "Встаньте рядом и сложите ладони все вместе", parts: ["tpray"] },
  { id: "ttable", title: "Соберитесь в одном ряду", hint: "Вчетвером сядьте в один ряд, по одну сторону прохода", parts: ["ttable"] },
  { id: "tbells", title: "Соберите бубенцы командой", hint: "Восемь бубенцов за 30 секунд. Начинает один, видят все", parts: ["tbells"] },
];
/** Пока не найдено, видно только, что секрет есть */
export const SECRET: readonly Quest[] = [
  { id: "manger", title: "Тихое место", hint: "Вы подошли к яслям", parts: ["manger"] },
  { id: "mirror", title: "Кто это там?", hint: "Вы нашли зеркало", parts: ["mirror"] },
  { id: "dark", title: "При свечах", hint: "Вы погасили весь верхний свет", parts: ["dark"] },
];
/** Засчитываются сами, когда человек пробует, что умеет прогулка. Поручения по шагам — в errands.ts */
export const TRY_OUT: readonly Quest[] = [
  { id: "gate", title: "Откройте ворота", hint: "Выход со двора на улицу", parts: ["gate"] },
  { id: "bench", title: "Посидите на лавочке", hint: "Лавочки во дворе и на остановке", parts: ["bench"] },
  { id: "sky", title: "Найдите звезду на небе", hint: "Самая яркая, над церковью. Смотрите с улицы", parts: ["sky"] },
  { id: "salamj", title: "Поздоровайтесь с братом Анатолием", hint: "Подойдите и выберите «Салам» в круге действий", parts: ["salamj"] },
  { id: "meet", title: "Познакомьтесь с кем-нибудь", hint: "Пожмите руку или обнимите другого гостя прогулки", parts: ["meet"] },
  { id: "knees", title: "Помолитесь на коленях", hint: "Круг действий, «На коленях»", parts: ["knees"] },
  { id: "lift", title: "Верните стул в ряд", hint: "Возьмите стул и поставьте его туда, где он стоял", parts: ["lift"] },
  { id: "cams", title: "Проверьте камеры", hint: "Сядьте за компьютер в братской, за сценой", parts: ["cams"] },
  { id: "tour", title: "Обойдите всю церковь", hint: "Столовая, братская, нижний этаж, классы и двор за одну прогулку", parts: ["tour"] },
];

/** Что стоит баллов. Балл — это единица опыта; уровень и рейтинг от трат не падают */
export const PRICES: Partial<Record<Deed, number>> = { register: 100, guest: 30 };
/** Сколько баллов ещё можно потратить */
export const pointsOf = (xp: number, done: ReadonlySet<string>) => xp - Object.entries(PRICES).reduce((s, [d, price]) => s + (done.has(d) ? price : 0), 0);

/** Без чего последний шаг не засчитывается */
export const BEFORE_FINAL: readonly Deed[] = STORY.filter((q) => q.id !== "final").flatMap((q) => q.parts);

export const DAILIES = {
  quiz: { title: "Ответьте верно на три вопроса", hint: "Викторина" },
  piano: { title: "Сыграйте мелодию дня", hint: "Рояль на сцене слева" },
  lost: { title: "Найдите потерянную варежку", hint: "Кто-то обронил её в зале. Каждый день в новом месте" },
  order: { title: "Расставьте события", hint: "Экран на стене справа от сцены" },
  race: { title: "Соберите бубенцы за минуту", hint: "Начать можно отсюда" },
} as const;
export type Daily = keyof typeof DAILIES;
export const isDaily = (id: string): id is Daily => Object.hasOwn(DAILIES, id);
export const DAILY_XP = 25;
export const DAILY_QUIZ = 3;

/** Число из строки: одинаковое на телефоне и сервере */
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}
/** Перемешать одинаково при одинаковом seed */
export function shuffled<T>(list: readonly T[], seed: string): T[] {
  return list.map((v, i) => ({ v, k: seedOf(`${seed}:${i}`) })).sort((a, b) => a.k - b.k).map((x) => x.v);
}
/** Три задания дня: у всех одни и те же */
export const dailiesFor = (day: string): Daily[] => shuffled(Object.keys(DAILIES) as Daily[], `day:${day}`).slice(0, 3);

/** Награда за вход: растёт, пока человек заходит каждый день */
export const visitXp = (streak: number) => 10 + 5 * Math.min(Math.max(streak, 1) - 1, 6);
export const QUIZ_XP = { 1: 10, 2: 15, 3: 25 } as const;

/** Значки в профиле: считаются по сделанному, отдельно не хранятся */
export type Tally = { done: ReadonlySet<string>; quiz: number; streak: number; level: number };
export const BADGES: readonly { id: string; title: string; about: string; got: (t: Tally) => boolean }[] = [
  { id: "star", title: "Собиратель звезды", about: "Найти пять частей звезды", got: (t) => STAR_PARTS.every((p) => t.done.has(p)) },
  { id: "story", title: "Церковь готова", about: "Пройти главную историю", got: (t) => t.done.has("final") },
  { id: "music", title: "Музыкант", about: "Сыграть мелодию на рояле", got: (t) => t.done.has("piano") },
  { id: "quick", title: "Быстрые ноги", about: "Собрать бубенцы за минуту", got: (t) => t.done.has("race") },
  { id: "secrets", title: "Следопыт", about: "Найти все секреты", got: (t) => SECRET.every((q) => t.done.has(q.id)) },
  { id: "team", title: "Одна команда", about: "Сделать все задания вместе", got: (t) => TEAM.every((q) => t.done.has(q.id)) },
  { id: "guest", title: "Гость вечера", about: "Зарегистрироваться за баллы", got: (t) => t.done.has("register") },
  { id: "driver", title: "Водитель", about: "Припарковать машину, прокатиться и подвезти соседку", got: (t) => ["park", "trip", "taxi"].every((d) => t.done.has(d)) },
  { id: "garden", title: "Садовник", about: "Сделать все задания в саду", got: (t) => (["gtree", "gfire", "gcocoa", "grink", "gslide", "gmaze"] as const).every((d) => t.done.has(d)) },
  { id: "studio", title: "Съёмочная группа", about: "Сделать все задания Эдика в студии", got: (t) => ["report", "montage", "script", "chroma"].every((d) => t.done.has(d)) },
  { id: "quiz10", title: "Знаток", about: "10 верных ответов", got: (t) => t.quiz >= 10 },
  { id: "quiz40", title: "Книжник", about: "40 верных ответов", got: (t) => t.quiz >= 40 },
  { id: "streak3", title: "Верный гость", about: "Заходить три дня подряд", got: (t) => t.streak >= 3 },
  { id: "level10", title: "Десятый уровень", about: "Дойти до 10 уровня", got: (t) => t.level >= 10 },
];

export const NICK = { min: 2, max: 20 } as const;
/** Ник без лишних пробелов и невидимых знаков */
export const cleanNick = (raw: string) => raw.normalize("NFC").replace(/[\p{C}\p{Z}]+/gu, " ").trim();
/** Латинские буквы, которые на экране не отличить от русских */
const TWINS: Record<string, string> = { ё: "е", a: "а", c: "с", e: "е", k: "к", m: "м", o: "о", p: "р", t: "т", x: "х", y: "у" };
/** По этому ключу ники сравниваются: «Ёлка» и «елка» — один и тот же, и чужой ник не подделать латинской буквой */
export const nickKey = (nick: string) => nick.toLowerCase().replace(/[ёacekmoptxy]/g, (l) => TWINS[l]);
export const NICK_SHAPE = /^[\p{L}\p{N}][\p{L}\p{N} ._'’-]*$/u;
export const nickFits = (nick: string) => [...nick].length >= NICK.min && [...nick].length <= NICK.max && NICK_SHAPE.test(nick);
