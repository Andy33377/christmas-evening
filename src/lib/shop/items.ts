/** Вещи для прогулки, которые берут за звёзды: один раз и навсегда. bit — номер вещи в маске «что куплено и что надето» */
export const ITEMS = [
  { id: "ring", bit: 1, title: "Обручальное кольцо", short: "Кольцо", stars: 50, about: "Золотое кольцо на правой руке" },
  { id: "bouquet", bit: 2, title: "Букет", short: "Букет", stars: 25, about: "Букет в левой руке" },
  { id: "sparkler", bit: 4, title: "Бенгальский огонь", short: "Огонёк", stars: 10, about: "Искрится в правой руке" },
] as const;
export type ItemId = (typeof ITEMS)[number]["id"];
/** Предложение: дарят кольцо, но встав на колено. Номер в сообщениях прогулки, вещи с ним нет */
export const PROPOSE = 8;
/** какая вещь переходит из рук в руки */
export const giftBit = (item: number) => (item === PROPOSE ? 1 : item);
export const GEAR = { ring: 1, bouquet: 2, sparkler: 4 } as const;
