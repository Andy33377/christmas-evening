import { giftBit, PROPOSE } from "@/lib/shop/items";

/** Подарок или предложение: кто кому, знает владелец; здесь — что и на каком это шаге */
export type Deal = { /** вещь или PROPOSE */ item: number; state: "ask" | "yes" | "no"; /** когда предложил и когда ответили, performance.now */ asked: number; at: number };
/** Подарок уже в чужих руках; кольцо на пальце, мс после ответа */
export const PASS_MS = 800;
export const RING_MS = 1750;
export const passMs = (item: number) => (item === PROPOSE ? RING_MS : PASS_MS);
/** Сколько длится сцена после ответа; после «да» на предложение дальше объятие */
export const dealMs = (d: Pick<Deal, "item" | "state">) => (d.state === "ask" ? Infinity : d.state === "no" ? 1200 : d.item === PROPOSE ? 3300 : 1800);
/** Сколько ждать ответа: чуть меньше, чем сервер (OFFER_MS в relay.mjs) */
export const ANSWER_MS = 40_000;
/** Что надето, когда вещь перешла: подаренное уходит из рук, а после предложения кольца у обоих */
export const afterGift = (role: "give" | "take", item: number, wear: number) => (role === "take" || item === PROPOSE ? wear | giftBit(item) : wear & ~giftBit(item));
