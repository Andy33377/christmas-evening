"use client";

import { useState } from "react";
import { Check, Download } from "lucide-react";
import { download, isHd, setHd } from "@/components/quality";
import { modelFiles } from "@/components/venue-model";
import { SecondaryButton } from "@/components/ui";

/** Загрузить графику в полном качестве */
export function HdButton() {
  const [on, setOn] = useState(isHd); // меню открывается только на телефоне, на сервере его не рисуют
  const [part, setPart] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = async () => {
    setNote(null);
    setPart(0);
    try {
      await download(modelFiles(), setPart);
      setHd(true);
      setOn(true);
      setNote("Готово. Закройте приложение и откройте снова.");
    } catch {
      setNote("Не загрузилось. Проверьте интернет и нажмите ещё раз.");
    }
    setPart(null);
  };
  const off = () => {
    setHd(false);
    setOn(false);
    setNote("Обычное качество — со следующего открытия.");
  };

  return (
    <div>
      <SecondaryButton type="button" disabled={part !== null} onClick={on ? off : load} className="w-full">
        {on ? <Check size={18} aria-hidden /> : <Download size={18} aria-hidden />}
        {part !== null ? `Загружаю… ${Math.round(part * 100)}%` : on ? "Графика HD включена" : "Загрузить графику HD"}
      </SecondaryButton>
      <p role="status" className="mt-1.5 text-center text-[13px] leading-snug text-soft">
        {note ?? (on ? "Нажмите, чтобы вернуть обычную." : "Около 25 МБ. Для новых телефонов: на слабых может тормозить.")}
      </p>
    </div>
  );
}
