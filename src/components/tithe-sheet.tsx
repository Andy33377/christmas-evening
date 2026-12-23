"use client";

import { useState } from "react";
import { Star, X } from "lucide-react";
import { TITHE_STARS } from "@/lib/tithe/rules";
import { haptic, payInvoice, tmaFetch } from "@/lib/telegram/webapp-client";
import { plural } from "@/lib/time";

const FAILED = "Не получилось. Звёзды не списаны, попробуйте ещё раз.";
const stars = (n: number) => `${n.toLocaleString("ru")} ${plural(n, ["звезду", "звезды", "звёзд"])}`;

/** Десятина: человек вводит сумму, дальше открывается окно оплаты Telegram. Сверху экрана, чтобы клавиатура не закрыла поле. */
export function TitheSheet({ onPaid, onClose }: { onPaid: () => void; onClose: () => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [thanks, setThanks] = useState<number | null>(null);
  const amount = Number(value);
  const valid = amount >= TITHE_STARS.min && amount <= TITHE_STARS.max;

  const pay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await tmaFetch("/api/tithe", { method: "POST", body: JSON.stringify({ stars: amount }) });
      if (!r.ok) return setNote(r.status === 429 ? "Слишком много попыток. Подождите минуту." : FAILED);
      const status = await payInvoice(((await r.json()) as { link: string }).link);
      if (status === "paid") {
        haptic("success");
        setThanks(amount);
        onPaid();
      } else if (status === "pending") setNote("Платёж обрабатывается. Бот напишет, когда звёзды дойдут.");
      else if (status === "unsupported") setNote("Оплата звёздами работает в приложении Telegram. Обновите его и откройте зал там.");
      else if (status === "failed") setNote(FAILED);
    } catch {
      setNote("Нет соединения. Проверьте интернет и попробуйте ещё раз.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      role="dialog"
      aria-label="Десятина"
      data-window
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
      className="fade fixed inset-x-3 top-[calc(var(--safe-top)+8px)] z-30 mx-auto max-w-md space-y-3 rounded-3xl bg-night p-4 tiny:p-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-[20px] font-medium">{thanks ? "Спасибо!" : "Десятина"}</h2>
          <p className="mt-0.5 text-[14px] tiny:hidden leading-snug text-soft">{thanks ? `Вы положили ${stars(thanks)}.` : "Сколько звёзд Telegram положить? Гости в зале сумму не увидят."}</p>
        </div>
        <button type="button" aria-label="Закрыть" onClick={onClose} className="press grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-ivory/8 text-ivory">
          <X size={20} aria-hidden />
        </button>
      </div>
      {!thanks && (
        <form onSubmit={pay} className="space-y-3">
          <div className="flex gap-2 tiny:hidden">
            {TITHE_STARS.quick.map((n) => (
              <button key={n} type="button" aria-pressed={amount === n} onClick={() => setValue(String(n))} className={`press h-10 flex-1 rounded-full text-[15px] font-medium tabular-nums ${amount === n ? "bg-ivory/85 text-night" : "bg-ivory/10 text-ivory"}`}>
                {n}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <label className="relative min-w-0 flex-1">
              <Star size={18} aria-hidden className="absolute left-3.5 top-3.25 fill-gold text-gold" />
              <input
                value={value}
                onChange={(e) => setValue(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 5))}
                inputMode="numeric"
                autoComplete="off"
                enterKeyHint="done"
                aria-label="Сумма в звёздах"
                placeholder="Своя сумма"
                className="h-11 w-full rounded-2xl bg-raised pl-10 pr-3 text-[16px] tabular-nums text-ivory outline-none ring-gold/70 placeholder:text-soft focus:ring-2"
              />
            </label>
            <button type="submit" disabled={!valid || busy} className="press h-11 shrink-0 rounded-2xl bg-gold-light px-5 text-[16px] font-medium text-night disabled:opacity-40">
              {busy ? "Ждём…" : "Положить"}
            </button>
          </div>
          {amount > TITHE_STARS.max && <p className="text-[13px] text-soft">За один раз не больше {TITHE_STARS.max.toLocaleString("ru")} звёзд.</p>}
          {note && (
            <p role="alert" className="text-[14px] leading-snug text-gold-light">
              {note}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
