"use client";

import { useCallback, useEffect, useState } from "react";
import { ITEMS, type ItemId } from "@/lib/shop/items";
import { haptic, payInvoice, tmaFetch } from "@/lib/telegram/webapp-client";

const KEY = "walk-wear";
const read = () => {
  try {
    return Number(localStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
};
const keep = (mask: number) => {
  try {
    localStorage.setItem(KEY, String(mask));
  } catch {}
};
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const owns = async () => {
  const r = await tmaFetch("/api/shop");
  return r.ok ? ((await r.json()) as { owned: number }).owned : null;
};

/**
 * Вещи человека: что куплено и что надето. tap — надеть или снять своё, чужое — купить за звёзды.
 * onBought — вещь стала нашей: серверу прогулки нужен новый пропуск. note — что сказать человеку.
 */
export function useShop(active: boolean, onBought: () => void, note: (text: string) => void) {
  const [owned, setOwned] = useState(0);
  const [chosen, setChosen] = useState(read);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!active) return;
    let over = false;
    void owns().then(
      (mask) => {
        if (!over && mask !== null) setOwned(mask);
      },
      () => {},
    );
    return () => {
      over = true;
    };
  }, [active]);

  const put = useCallback((change: (mask: number) => number) => {
    setChosen((was) => {
      const mask = change(was);
      keep(mask);
      return mask;
    });
  }, []);

  /** вещь отдали или получили: пока сайт не записал, она всё равно уже в руках */
  const change = useCallback((bit: number, mine: boolean) => {
    if (mine) setOwned((mask) => mask | bit);
    put((mask) => (mine ? mask | bit : mask & ~bit));
  }, [put]);
  /** отнести на сайт расписку о подарке, чтобы он остался и в следующий раз */
  const claim = useCallback(async (receipt: string) => {
    for (let i = 0; i < 4; i++) {
      const r = await tmaFetch("/api/shop/gift", { method: "POST", body: JSON.stringify({ receipt }) }).catch(() => null);
      if (r?.ok) return setOwned(((await r.json()) as { owned: number }).owned);
      if (r && r.status < 500 && r.status !== 429) return;
      await pause(2000 * (i + 1));
    }
  }, []);

  const tap = async (id: ItemId) => {
    const item = ITEMS.find((i) => i.id === id)!;
    if (owned & item.bit) {
      haptic("tap");
      return put((mask) => mask ^ item.bit);
    }
    if (busy) return;
    setBusy(true);
    const mine = (mask: number) => {
      haptic("success");
      setOwned(mask);
      put((worn) => worn | item.bit);
      onBought();
      note(`${item.title}: готово`);
    };
    try {
      const r = await tmaFetch("/api/shop", { method: "POST", body: JSON.stringify({ item: id }) });
      if (!r.ok) return note(r.status === 429 ? "Слишком много попыток. Подождите минуту." : "Не получилось. Звёзды не списаны.");
      const answer = (await r.json()) as { link?: string; owned?: number };
      if (!answer.link) return mine(answer.owned ?? 0); // уже куплено, просто список не успел загрузиться
      const status = await payInvoice(answer.link);
      if (status === "unsupported") return note("Оплата звёздами работает в приложении Telegram");
      if (status === "failed") return note("Не получилось. Звёзды не списаны.");
      if (status === "cancelled") return;
      // об оплате бот узнаёт чуть позже телефона
      for (let i = 0; i < 8; i++) {
        const mask = await owns().catch(() => null);
        if (mask !== null && mask & item.bit) return mine(mask);
        await pause(1500);
      }
      note("Платёж обрабатывается. Вещь появится чуть позже.");
    } catch {
      note("Нет соединения. Попробуйте ещё раз.");
    } finally {
      setBusy(false);
    }
  };

  return { owned, wear: owned & chosen, tap, change, claim };
}
