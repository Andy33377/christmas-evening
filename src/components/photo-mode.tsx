"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Check, LoaderCircle, SwitchCamera, X } from "lucide-react";
import { haptic, tmaFetch } from "@/lib/telegram/webapp-client";
import { PadButton } from "./walk-pad";

/** self — человек снимает себя, front — то, на что смотрит */
export type Lens = "self" | "front";
export type Snapshot = { image: Blob; /** снято у фотозоны */ booth: boolean };

const ERRORS: Record<string, string> = {
  no_chat: "Бот пока не может вам написать. Откройте бота, нажмите «Запустить» и отправьте ещё раз",
  rate_limited: "Слишком много снимков подряд. Подождите минуту",
};
async function send(image: Blob): Promise<string | null> {
  try {
    const r = await tmaFetch("/api/game/photo", { method: "POST", body: image, headers: { "Content-Type": "image/jpeg" } });
    if (r.ok) return null;
    return ERRORS[((await r.json()) as { error: string }).error] ?? "Не отправилось. Попробуйте ещё раз";
  } catch {
    return "Нет связи. Попробуйте ещё раз";
  }
}

/** Фото на память поверх зала: снять, посмотреть и получить снимок в чат с ботом. Зал под ним живой: можно ходить и поворачиваться */
export function PhotoMode({ lens, onLens, take, wanted, onSent, onClose }: { lens: Lens; onLens: (l: Lens) => void; take: () => Promise<Snapshot | null>; /** задание с фотозоной ещё не выполнено */ wanted: boolean; onSent: (s: Snapshot) => void; onClose: () => void }) {
  const [shot, setShot] = useState<(Snapshot & { url: string; state: "sending" | "sent" | "failed"; error?: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const url = useRef("");
  useEffect(() => () => URL.revokeObjectURL(url.current), []);

  const deliver = async (s: Snapshot) => {
    setShot({ ...s, url: url.current, state: "sending" });
    const error = await send(s.image);
    haptic(error ? "error" : "success");
    setShot((now) => now && { ...now, state: error ? "failed" : "sent", error: error ?? undefined });
    if (!error) onSent(s);
  };
  const shoot = async () => {
    if (busy) return;
    setBusy(true);
    haptic("heavy");
    const s = await take();
    setBusy(false);
    if (!s) return;
    URL.revokeObjectURL(url.current);
    url.current = URL.createObjectURL(s.image);
    void deliver(s);
  };

  if (shot)
    return (
      <div role="dialog" aria-label="Снимок" data-window className="fade fixed inset-0 z-30 flex flex-col items-center justify-center gap-4 bg-night/90 px-5 pb-[calc(var(--safe-bottom)+16px)] pt-[calc(var(--safe-top)+16px)] text-ivory short:flex-row">
        {/* eslint-disable-next-line @next/next/no-img-element -- снимок из памяти телефона */}
        <img src={shot.url} alt="Ваш снимок" className="min-h-0 max-w-full shrink rounded-3xl object-contain" />
        <div className="flex w-full max-w-sm shrink-0 flex-col gap-3">
          <p role="status" className="flex items-center justify-center gap-2 text-center text-[15px] leading-snug">
            {shot.state === "sending" && <LoaderCircle aria-hidden size={20} className="shrink-0 animate-spin motion-reduce:animate-none" />}
            {shot.state === "sent" && <Check aria-hidden size={20} className="shrink-0 text-gold-light" />}
            {shot.state === "sending" ? "Отправляем вам в Telegram…" : shot.state === "sent" ? "Готово! Фото в вашем чате с ботом" : shot.error}
          </p>
          {shot.state === "sent" && wanted && !shot.booth && <p className="text-center text-[13px] leading-snug text-soft">Для задания снимитесь у бордовой фотозоны в коридоре, напротив зеркала</p>}
          <div className="flex gap-2">
            <button type="button" disabled={shot.state === "sending"} onClick={() => setShot(null)} className="press h-12 flex-1 rounded-2xl bg-ivory/12 text-[15px] disabled:opacity-50">
              Снять ещё
            </button>
            {shot.state === "failed" ? (
              <button type="button" onClick={() => void deliver(shot)} className="press h-12 flex-1 rounded-2xl bg-gold-light text-[15px] font-medium text-night">
                Отправить снова
              </button>
            ) : (
              <button type="button" onClick={onClose} className="press h-12 flex-1 rounded-2xl bg-gold-light text-[15px] font-medium text-night">
                Готово
              </button>
            )}
          </div>
        </div>
      </div>
    );
  return (
    <div role="group" aria-label="Фотокамера" className="pointer-events-none absolute inset-0 z-20 text-ivory">
      <p className="absolute inset-x-6 bottom-[calc(var(--safe-bottom)+116px)] mx-auto w-fit rounded-2xl bg-night/80 px-4 py-2 text-center text-[14px] leading-snug">Ведите пальцем, чтобы выбрать кадр. Фото придёт вам в чат с ботом</p>
      <div className="pointer-events-auto absolute bottom-[calc(var(--safe-bottom)+22px)] left-1/2 flex -translate-x-1/2 items-center gap-5">
        <PadButton label="Закрыть фотокамеру" Icon={X} onPress={onClose} className="h-13 w-13" />
        <button
          type="button"
          aria-label="Сделать фото"
          disabled={busy}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => void shoot()}
          className="press grid h-20 w-20 place-items-center rounded-full border-4 border-ivory bg-ivory/85 text-night"
        >
          <Camera aria-hidden size={30} />
        </button>
        <PadButton
          label={lens === "self" ? "Снимать зал" : "Снимать себя"}
          Icon={SwitchCamera}
          onPress={() => {
            haptic("tap");
            onLens(lens === "self" ? "front" : "self");
          }}
          className="h-13 w-13"
        />
      </div>
    </div>
  );
}
