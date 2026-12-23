import { prisma } from "@/lib/db";
import { plural } from "@/lib/time";
import { TITHE_STARS } from "./rules";

/**
 * Десятина: участник вводит сумму, бот выставляет счёт в звёздах, Telegram сам списывает их и сообщает боту.
 * Перед списанием Telegram ждёт согласия бота (pre_checkout_query), после — присылает successful_payment.
 * Кто сколько положил, в приложении не видно никому: администратор видит только общую сумму.
 */
export type PaymentUpdate = {
  pre_checkout_query?: { id: string; from?: { id: number }; currency: string; total_amount: number; invoice_payload: string };
  message?: {
    chat: { id: number };
    from?: { id: number };
    successful_payment?: { currency: string; total_amount: number; invoice_payload: string; telegram_payment_charge_id: string };
  };
};
type BotCall = (method: string, payload: Record<string, unknown>) => Promise<unknown>;

const PAYLOAD = "tithe";
const stars = (n: number) => `${n} ${plural(n, ["звезда", "звезды", "звёзд"])}`;
const isTithe = (p: { currency: string; invoice_payload: string }) => p.currency === "XTR" && p.invoice_payload === PAYLOAD;

/** Ссылка на счёт для openInvoice; null — Telegram не ответил */
export async function createInvoice(amount: number, call: BotCall): Promise<string | null> {
  const r = (await call("createInvoiceLink", {
    title: "Десятина",
    description: "Добровольное пожертвование церкви «Спасение»",
    payload: PAYLOAD,
    provider_token: "",
    currency: "XTR",
    prices: [{ label: "Десятина", amount }],
  })) as { ok: boolean; result?: unknown };
  return r.ok && typeof r.result === "string" ? r.result : null;
}

/** true — сообщение было про оплату. Ошибка базы не глотается: Telegram пришлёт сообщение об оплате ещё раз. */
export async function handlePayment(update: PaymentUpdate, call: BotCall): Promise<boolean> {
  const ask = update.pre_checkout_query;
  if (ask) {
    const ok = isTithe(ask) && ask.total_amount >= TITHE_STARS.min && ask.total_amount <= TITHE_STARS.max;
    await call("answerPreCheckoutQuery", { pre_checkout_query_id: ask.id, ok, ...(!ok && { error_message: "Счёт устарел. Введите сумму ещё раз." }) });
    return true;
  }
  const { message } = update;
  const paid = message?.successful_payment;
  if (!paid || !message.from) return false;
  if (!isTithe(paid)) return true;
  const { count } = await prisma.tithePayment.createMany({
    data: { chargeId: paid.telegram_payment_charge_id, telegramId: BigInt(message.from.id), stars: paid.total_amount },
    skipDuplicates: true,
  });
  if (count) await call("sendMessage", { chat_id: message.chat.id, text: `Спасибо! Ваша десятина: ${stars(paid.total_amount)}.` });
  return true;
}

export async function titheTotal() {
  const { _sum, _count } = await prisma.tithePayment.aggregate({ _sum: { stars: true }, _count: true });
  return { stars: _sum.stars ?? 0, count: _count };
}
