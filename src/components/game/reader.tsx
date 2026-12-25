"use client";

import { useState } from "react";
import { GIFT_VERSES, NATIVITY } from "@/lib/game/scripture";
import { GIFTS } from "@/lib/game/rules";
import { PrimaryButton, SecondaryButton } from "@/components/ui";
import { GameWindow } from "./window";

/** Книга на столе: рассказ о Рождестве по Луке и Матфею */
export function BibleWindow({ onRead, onClose }: { onRead: () => void; onClose: () => void }) {
  const [page, setPage] = useState(0);
  const last = page === NATIVITY.length - 1;
  const { title, from, verses } = NATIVITY[page];
  return (
    <GameWindow
      label="Библия"
      title={title}
      onClose={onClose}
      wide
      footer={
        <div className="flex gap-2">
          {page > 0 && (
            <SecondaryButton className="flex-1" onClick={() => setPage(page - 1)}>
              Назад
            </SecondaryButton>
          )}
          <PrimaryButton
            className="flex-2"
            onClick={() => {
              if (!last) return setPage(page + 1);
              onRead();
              onClose();
            }}
          >
            {last ? "Прочитано" : "Дальше"}
          </PrimaryButton>
        </div>
      }
    >
      <div key={page} className="space-y-1.5 font-display text-[17px] leading-relaxed text-pretty">
        {verses.map((v, i) => (
          <p key={i}>
            <sup className="mr-1 font-sans text-[11px] text-gold-light">{from + i}</sup>
            {v}
          </p>
        ))}
      </div>
    </GameWindow>
  );
}

/** Карточка со стихом: подарок, ясли, звезда */
export function VerseWindow({ label, title, text, reference, note, button = "Хорошо", onButton, onClose }: { label: string; title: string; text: string; reference: string; note?: string; button?: string; onButton?: () => void; onClose: () => void }) {
  return (
    <GameWindow
      label={label}
      title={title}
      onClose={onClose}
      footer={
        <PrimaryButton
          onClick={() => {
            onButton?.();
            onClose();
          }}
        >
          {button}
        </PrimaryButton>
      }
    >
      <blockquote className="py-1 text-center font-display text-[20px] leading-snug text-balance short:text-[18px]">{text}</blockquote>
      <p className="mt-2 text-center text-[14px] text-gold-light">{reference}</p>
      {note && <p className="mt-3 text-center text-[14px] leading-snug text-soft">{note}</p>}
    </GameWindow>
  );
}

export function GiftWindow({ gift, onClose }: { gift: string; onClose: () => void }) {
  const i = Math.max(0, (GIFTS as readonly string[]).indexOf(gift));
  const { text, ref } = GIFT_VERSES[i];
  return <VerseWindow label="Подарок" title="В подарке стих" text={text} reference={ref} onClose={onClose} />;
}
