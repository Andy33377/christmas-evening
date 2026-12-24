/** Персонажи на выбор: человек решает сам, по данным гостя ничего не угадывается */
export const HEROES = ["a", "b", "c", "d", "e", "f"] as const;
/** g — тот же парень в жёлтом свитере, только для ников из GOLD_HERO_USERNAMES (организатор) */
export const GOLD = "g" as const;
export type Hero = (typeof HEROES)[number] | typeof GOLD;
/** Какой файл фигуры у персонажа: жёлтый свитер перекрашивается на телефоне из парня «a» */
export const heroModel = (h: Hero): (typeof HEROES)[number] => (h === GOLD ? "a" : h);
/** Персонажи, между которыми человек переключается сам */
export const heroesFor = (gold: boolean): Hero[] => (gold ? [GOLD, ...HEROES.slice(1)] : [...HEROES]);
