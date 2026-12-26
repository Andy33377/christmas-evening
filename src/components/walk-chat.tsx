"use client";

import { useEffect, useRef, useState } from "react";
import { SendHorizontal, X } from "lucide-react";
import { CHAT, PHRASES } from "@/lib/online/protocol";
import { haptic } from "@/lib/telegram/webapp-client";

export type ChatLine = { id: number; name: string; text: string; mine: boolean };

const FEED = 4;
const who = (l: ChatLine) => (l.mine ? "Вы" : l.name || "Гость");

/** Последние сообщения поверх зала: появляются и сами гаснут, ходить не мешают. Стоят над рядом действия («Сказать спасибо»): рядом с ним на узком экране не помещаются */
export function ChatFeed({ lines }: { lines: ChatLine[] }) {
  return (
    <ul role="log" aria-label="Сообщения в зале" className="pointer-events-none absolute bottom-[calc(var(--safe-bottom)+234px)] left-[calc(var(--safe-left)+16px)] z-10 flex max-w-[min(300px,calc(100vw-190px))] flex-col items-start gap-1.5 short:bottom-[calc(var(--safe-bottom)+16px)] short:left-[calc(var(--safe-left)+156px)] short:max-w-[min(300px,calc(100vw-var(--safe-left)-var(--safe-right)-330px))] short:*:nth-last-[n+3]:hidden">
      {lines.slice(-FEED).map((l) => (
        <li key={l.id} className="chat-line rounded-2xl bg-night/75 px-3 py-1.5 text-[14px] leading-snug text-ivory wrap-anywhere">
          <span className="text-ivory/65">{who(l)}: </span>
          {l.text}
        </li>
      ))}
    </ul>
  );
}

/** Чат сверху экрана: клавиатура телефона его не закрывает. typing: false — старый сервер, только готовые фразы */
export function ChatPanel({ lines, typing, onSay, onClose }: { lines: ChatLine[]; typing: boolean; onSay: (what: number | string) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const [wait, setWait] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLUListElement>(null);
  useEffect(() => {
    // на компьютере сразу можно печатать; на телефоне клавиатура открывается по нажатию на поле
    if (matchMedia("(pointer: fine)").matches) field.current?.focus();
  }, []);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lines]);
  useEffect(() => {
    if (!wait) return;
    const t = setTimeout(() => setWait(false), CHAT.pauseMs);
    return () => clearTimeout(t);
  }, [wait]);
  const ready = !wait && !!text.trim();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    haptic("tap");
    onSay(text.trim());
    setText("");
    setWait(true);
  };

  return (
    <section
      role="dialog"
      aria-label="Чат"
      data-window
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
      className="fade fixed inset-x-3 top-[calc(var(--safe-top)+8px)] z-30 mx-auto max-w-lg space-y-2 rounded-3xl bg-night p-3"
    >
      {lines.length > 0 && (
        <ul ref={log} aria-label="История" className="max-h-[30dvh] space-y-1 short:max-h-[24dvh] tiny:hidden overflow-y-auto overscroll-contain px-1 text-[14px] leading-snug text-ivory wrap-anywhere">
          {lines.map((l) => (
            <li key={l.id}>
              <span className="text-soft">{who(l)}: </span>
              {l.text}
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-2">
        {typing ? (
          <form onSubmit={submit} className="flex min-w-0 flex-1 gap-2">
            <input
              ref={field}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={CHAT.max}
              enterKeyHint="send"
              autoComplete="off"
              aria-label="Сообщение"
              placeholder="Сообщение всем в зале"
              className="h-11 min-w-0 flex-1 rounded-2xl bg-raised px-3.5 text-[16px] text-ivory outline-none ring-gold/70 placeholder:text-soft focus:ring-2"
            />
            <button type="submit" aria-label="Отправить" disabled={!ready} className="press grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gold-light text-night disabled:opacity-40">
              <SendHorizontal size={20} aria-hidden />
            </button>
          </form>
        ) : (
          <p className="flex-1 px-1 text-[13px] leading-snug text-soft">Пока только готовые фразы: свои сообщения появятся после обновления сервера прогулки</p>
        )}
        <button type="button" aria-label="Закрыть чат" onClick={onClose} className="press grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-ivory/8 text-ivory">
          <X size={20} aria-hidden />
        </button>
      </div>
      <div role="group" aria-label="Готовые фразы" className="flex flex-wrap gap-2 tiny:hidden">
        {PHRASES.map((p, i) => (
          <button
            key={p}
            type="button"
            aria-label={`Сказать: ${p}`}
            onClick={() => {
              haptic("tap");
              onSay(i);
              onClose();
            }}
            className="press h-9 rounded-full bg-ivory/10 px-3 text-[14px] font-medium text-ivory"
          >
            {p}
          </button>
        ))}
      </div>
    </section>
  );
}
