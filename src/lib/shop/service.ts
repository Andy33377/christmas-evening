import { prisma } from "@/lib/db";
import type { PaymentUpdate } from "@/lib/tithe/service";
import { ITEMS, type ItemId } from "./items";

/**
 * Вещи за звёзды. Порядок тот же, что у десятины: счёт от бота, согласие перед списанием, запись после оплаты.
 * Цену знает только сервер: телефон присылает лишь название вещи.
 */
type BotCall = (method: string, payload: Record<string, unknown>) => Promise<unknown>;

const PREFIX = "item:";
const find = (payload: string) => ITEMS.find((i) => PREFIX + i.id === payload);

/** Ссылка на счёт для openInvoice; null — Telegram не ответил */
export async function createItemInvoice(id: ItemId, call: BotCall): Promise<string | null> {
  const item = ITEMS.find((i) => i.id === id)!;
  const r = (await call("createInvoiceLink", {
    title: item.title,
    description: `${item.about}. Покупается один раз`,
    payload: PREFIX + item.id,
    provider_token: "",
    currency: "XTR",
    prices: [{ label: item.title, amount: item.stars }],
  })) as { ok: boolean; result?: unknown };
  return r.ok && typeof r.result === "string" ? r.result : null;
}

/** true — это было про вещь. Ошибка базы не глотается: Telegram пришлёт сообщение об оплате ещё раз. */
export async function handleShopPayment(update: PaymentUpdate, call: BotCall): Promise<boolean> {
  const ask = update.pre_checkout_query;
  if (ask) {
    if (!ask.invoice_payload.startsWith(PREFIX)) return false;
    const item = find(ask.invoice_payload);
    const fair = !!item && ask.currency === "XTR" && ask.total_amount === item.stars;
    const has = fair && !!ask.from && ((await ownedMask(ask.from.id)) & item.bit) !== 0; // старый счёт мог остаться открытым
    const ok = fair && !has;
    await call("answerPreCheckoutQuery", { pre_checkout_query_id: ask.id, ok, ...(!ok && { error_message: has ? "Эта вещь у вас уже есть." : "Счёт устарел. Попробуйте ещё раз." }) });
    return true;
  }
  const { message } = update;
  const paid = message?.successful_payment;
  if (!paid?.invoice_payload.startsWith(PREFIX) || !message?.from) return false;
  const item = find(paid.invoice_payload);
  if (!item || paid.currency !== "XTR") return true;
  const { count } = await prisma.purchase.createMany({
    data: { chargeId: paid.telegram_payment_charge_id, telegramId: BigInt(message.from.id), item: item.id, stars: paid.total_amount },
    skipDuplicates: true,
  });
  if (count) await call("sendMessage", { chat_id: message.chat.id, text: `Спасибо! «${item.title}» теперь ваше: наденьте в прогулке через кнопку «Действия».` });
  return true;
}

/** Записать подаренную вещь. Одна расписка — одна запись, сколько бы раз её ни принесли */
export async function acceptGift(telegramId: number, gift: { key: string; bit: number }) {
  const item = ITEMS.find((i) => i.bit === gift.bit);
  if (item) await prisma.purchase.createMany({ data: { chargeId: gift.key, telegramId: BigInt(telegramId), item: item.id, stars: 0 }, skipDuplicates: true });
}

/** Что у человека есть, купленное и подаренное, — маска из bit */
export async function ownedMask(telegramId: number): Promise<number> {
  const rows = await prisma.purchase.findMany({ where: { telegramId: BigInt(telegramId) }, select: { item: true }, distinct: ["item"] });
  return ITEMS.reduce((mask, i) => (rows.some((r) => r.item === i.id) ? mask | i.bit : mask), 0);
}
