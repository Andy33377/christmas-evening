import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { handleBotUpdate } from "@/lib/admin-login";
import { createInvoice, handlePayment, titheTotal } from "@/lib/tithe/service";
import { titheSchema } from "@/lib/validation";
import { resetDb } from "./helpers/db";

beforeEach(() => resetDb());
afterAll(() => prisma.$disconnect());

const paid = (id: string, amount = 100, over = {}) => ({
  message: { chat: { id: 7 }, from: { id: 7 }, successful_payment: { currency: "XTR", total_amount: amount, invoice_payload: "tithe", telegram_payment_charge_id: id, ...over } },
});
const ask = (over = {}) => ({ pre_checkout_query: { id: "q", currency: "XTR", total_amount: 100, invoice_payload: "tithe", ...over } });
const ok = () => vi.fn(async () => ({ ok: true }) as unknown);

describe("десятина звёздами", () => {
  it("сумма — только целое число от 1 до 10 000", () => {
    for (const stars of [1, 250, 10_000]) expect(titheSchema.safeParse({ stars }).success).toBe(true);
    for (const stars of [0, -5, 1.5, 10_001, "100", NaN, null]) expect(titheSchema.safeParse({ stars }).success).toBe(false);
  });

  it("счёт выставляется в звёздах на введённую сумму; без ответа Telegram ссылки нет", async () => {
    const call = vi.fn(async () => ({ ok: true, result: "https://t.me/$x" }) as unknown);
    expect(await createInvoice(77, call)).toBe("https://t.me/$x");
    expect(call).toHaveBeenCalledWith("createInvoiceLink", expect.objectContaining({ currency: "XTR", provider_token: "", prices: [{ label: "Десятина", amount: 77 }] }));
    expect(await createInvoice(77, vi.fn(async () => ({ ok: false })))).toBeNull();
  });

  it("бот соглашается на свой счёт и отказывает чужому", async () => {
    const call = ok();
    expect(await handlePayment(ask(), call)).toBe(true);
    expect(call).toHaveBeenLastCalledWith("answerPreCheckoutQuery", { pre_checkout_query_id: "q", ok: true });
    for (const bad of [{ invoice_payload: "other" }, { currency: "USD" }, { total_amount: 10_001 }]) {
      await handlePayment(ask(bad), call);
      expect(call).toHaveBeenLastCalledWith("answerPreCheckoutQuery", expect.objectContaining({ ok: false }));
    }
  });

  it("платёж записывается один раз, даже если Telegram прислал его дважды", async () => {
    const call = ok();
    await Promise.all([handlePayment(paid("a"), call), handlePayment(paid("a"), call)]);
    await handlePayment(paid("b", 21), call);
    expect(await titheTotal()).toEqual({ stars: 121, count: 2 });
    expect(call).toHaveBeenCalledTimes(2);
    expect(call).toHaveBeenLastCalledWith("sendMessage", { chat_id: 7, text: "Спасибо! Ваша десятина: 21 звезда." });
  });

  it("чужая оплата не считается, обычные сообщения идут дальше", async () => {
    await handlePayment(paid("c", 5, { invoice_payload: "other" }), ok());
    expect(await titheTotal()).toEqual({ stars: 0, count: 0 });
    expect(await handlePayment({ message: { chat: { id: 7 }, from: { id: 7 } } }, ok())).toBe(false);
  });

  it("на /paysupport бот отвечает: этого требуют правила Telegram", async () => {
    const call = ok();
    await handleBotUpdate({ message: { chat: { id: 7, type: "private" }, from: { id: 7 }, text: "/paysupport" } }, call, "Bot");
    expect(call).toHaveBeenCalledWith("sendMessage", expect.objectContaining({ text: expect.stringContaining("организатору") }));
  });
});
