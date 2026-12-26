/** Задания Эдика: из чего собирают ролик, что говорят в микрофон и какой нужен фон. Окна — components/game/montage, script, chroma */

/** Кадры ролика по порядку */
export const REEL = [
  { id: "open", title: "Заставка", about: "Церковь вечером, идёт снег" },
  { id: "guests", title: "Гости", about: "Люди входят и здороваются" },
  { id: "choir", title: "Песня", about: "Хор поёт на сцене" },
  { id: "word", title: "Слово", about: "Рассказ о рождении Иисуса" },
  { id: "end", title: "Титры", about: "«Спасибо, что были с нами!»" },
] as const;
/** Неудачные кадры: в ролик не идут */
export const WASTE = [
  { id: "thumb", title: "Палец", about: "Кто-то закрыл объектив" },
  { id: "shoes", title: "Ботинки", about: "Камеру забыли выключить" },
] as const;
export type Shot = { id: string; title: string; about: string };
/** Конец музыки считается точным, если он не дальше этого от конца ролика, доли длины */
export const TRIM = { goal: 0.72, slack: 0.03 } as const;
export const trimmed = (at: number) => Math.abs(at - TRIM.goal) <= TRIM.slack;

/** Сценка о пастухах: реплики человека. mood — как сказать */
export const LINES = [
  { mood: "Спокойно", text: "Тихая сегодня ночь. Даже овцы уснули" },
  { mood: "С удивлением", text: "Смотрите! Какой свет на небе!" },
  { mood: "Шёпотом", text: "Кто это? Мне страшно" },
  { mood: "Радостно", text: "Родился Спаситель! Идём скорее в Вифлеем!" },
] as const;
/** Сколько времени на реплику, мс: как читают вслух не спеша */
export const lineMs = (text: string) => 900 + text.length * 85;
/** Голос слышен, если громче тишины столько времени. levels — громкость по кадрам, 0…1 */
export function heard(levels: readonly number[]): boolean {
  if (!levels.length) return false;
  const quiet = [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.1)];
  const bar = Math.max(0.018, quiet * 2.2);
  return levels.filter((l) => l > bar).length / levels.length > 0.18;
}

export type Backdrop = "field" | "desert" | "street" | "sea";
export const BACKDROPS: Record<Backdrop, string> = { street: "Зимняя улица", field: "Ночное поле", sea: "Дно моря", desert: "Пустыня" };
export const SCENES: readonly { say: string; back: Backdrop }[] = [
  { say: "Ты пастух. «В той стране были на поле пастухи, которые содержали ночную стражу»", back: "field" },
  { say: "Теперь ты мудрец с востока и едешь на верблюде за звездой", back: "desert" },
  { say: "А сейчас ты просто идёшь к нам на праздник", back: "street" },
];
