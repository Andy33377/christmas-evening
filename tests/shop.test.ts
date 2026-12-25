import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { ITEMS } from "@/lib/shop/items";
import { acceptGift, createItemInvoice, handleShopPayment, ownedMask } from "@/lib/shop/service";
import { handlePayment } from "@/lib/tithe/service";
import { shopSchema } from "@/lib/validation";
import { resetDb } from "./helpers/db";
import { createTicket, readGift } from "@/lib/online/ticket";
import { giftReceipt, readTicket } from "../server/online/relay.mjs";

beforeEach(() => resetDb());
afterAll(() => prisma.$disconnect());

const paid = (charge: string, payload: string, over = {}) => ({
  message: { chat: { id: 7 }, from: { id: 7 }, successful_payment: { currency: "XTR", total_amount: 50, invoice_payload: payload, telegram_payment_charge_id: charge, ...over } },
});
const ask = (payload: string, amount: number, currency = "XTR") => ({ pre_checkout_query: { id: "q", currency, total_amount: amount, invoice_payload: payload } });
const ok = () => vi.fn(async () => ({ ok: true }) as unknown);

describe("вещи за звёзды", () => {
  it("у каждой вещи свой номер и целая цена", () => {
    expect(ITEMS.map((i) => i.bit)).toEqual([1, 2, 4]);
    for (const i of ITEMS) expect(Number.isInteger(i.stars) && i.stars > 0).toBe(true);
    expect(shopSchema.safeParse({ item: "ring" }).success).toBe(true);
    for (const item of ["tithe", "", 1, null]) expect(shopSchema.safeParse({ item }).success).toBe(false);
  });

  it("счёт выставляется по цене вещи, а не по просьбе телефона", async () => {
    const call = vi.fn(async () => ({ ok: true, result: "https://t.me/$x" }) as unknown);
    expect(await createItemInvoice("ring", call)).toBe("https://t.me/$x");
    expect(call).toHaveBeenCalledWith("createInvoiceLink", expect.objectContaining({ payload: "item:ring", currency: "XTR", provider_token: "", prices: [{ label: "Обручальное кольцо", amount: 50 }] }));
    expect(await createItemInvoice("ring", vi.fn(async () => ({ ok: false })))).toBeNull();
  });

  it("бот соглашается только на свою вещь по своей цене; чужие счета не трогает", async () => {
    const call = ok();
    expect(await handleShopPayment(ask("item:ring", 50), call)).toBe(true);
    expect(call).toHaveBeenLastCalledWith("answerPreCheckoutQuery", { pre_checkout_query_id: "q", ok: true });
    for (const bad of [ask("item:ring", 1), ask("item:ring", 50, "USD"), ask("item:crown", 50)]) {
      expect(await handleShopPayment(bad, call)).toBe(true);
      expect(call).toHaveBeenLastCalledWith("answerPreCheckoutQuery", expect.objectContaining({ ok: false }));
    }
    expect(await handleShopPayment(ask("tithe", 50), call)).toBe(false);
    expect(await handleShopPayment(paid("t", "tithe"), call)).toBe(false);
    expect(await handleShopPayment({ message: { chat: { id: 7 }, from: { id: 7 } } }, call)).toBe(false);
  });

  it("купленное остаётся за человеком, повторное сообщение об оплате не считается дважды", async () => {
    const call = ok();
    expect(await ownedMask(7)).toBe(0);
    await Promise.all([handleShopPayment(paid("a", "item:ring"), call), handleShopPayment(paid("a", "item:ring"), call)]);
    await handleShopPayment(paid("b", "item:sparkler", { total_amount: 10 }), call);
    expect(await ownedMask(7)).toBe(5);
    expect(await ownedMask(8)).toBe(0);
    expect(await prisma.purchase.count()).toBe(2);
    expect(call).toHaveBeenCalledTimes(2);
    // второй раз ту же вещь не продаём, а другому человеку и другую вещь — да
    const again = (from: number, item: string, amount: number) => ({ pre_checkout_query: { ...ask(item, amount).pre_checkout_query, from: { id: from } } });
    const answers = [again(7, "item:ring", 50), again(8, "item:ring", 50), again(7, "item:bouquet", 25)].map(async (q) => {
      const said = ok();
      await handleShopPayment(q, said);
      return (said.mock.calls as unknown as [string, { ok: boolean }][])[0][1].ok;
    });
    expect(await Promise.all(answers)).toEqual([false, true, true]);
    // десятина про вещи ничего не знает
    await handlePayment(paid("c", "tithe"), call);
    expect(await prisma.purchase.count()).toBe(2);
  });

  it("подаренное записывается один раз и без звёзд", async () => {
    const key = "s".repeat(40);
    const code = (id: number) => readTicket(createTicket({ id, name: "", sees: false }, key), key)!.user;
    const gift = readGift(giftReceipt(code(7), code(8), 2, key), 8, key)!;
    await Promise.all([acceptGift(8, gift), acceptGift(8, gift)]);
    expect(await ownedMask(8)).toBe(2);
    expect(await prisma.purchase.findMany({ select: { stars: true, item: true } })).toEqual([{ stars: 0, item: "bouquet" }]);
  });
});
