import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Eye, Footprints, RotateCcw, X } from "lucide-react";
import { Legend, SeatMap, type SeatVisual } from "@/components/seat-map";
import { GlassButton, Notice, PrimaryButton, StateBadge } from "@/components/ui";
import type { PublicSeatMap } from "@/lib/booking/service";
import { SEATS } from "@/lib/hall-layout";
import { haptic, tmaFetch } from "@/lib/telegram/webapp-client";
import { formatEventTime } from "@/lib/time";
import { VENUE } from "@/lib/venue";
import type { Me } from "./types";

// Three.js не попадает в основной бандл: грузится, только когда открыта рассадка
const Hall3D = dynamic(() => import("@/components/hall-3d"), { ssr: false, loading: () => <MapLoading /> });

const BOOK_ERRORS: Record<string, string> = {
  taken: "Это место уже занято. Пожалуйста, выберите другое.",
  reserved: "Это место зарезервировано. Пожалуйста, выберите другое.",
  already_booked: "У вас уже есть забронированное место.",
  not_open: "Бронирование сейчас недоступно.",
  not_member: "Доступ только для участников закрытого канала.",
  membership_unavailable: "Не удалось проверить доступ. Попробуйте через минуту.",
  rate_limited: "Слишком много попыток. Подождите минуту.",
  invalid_input: "Проверьте имя и фамилию — только буквы.",
  preview: "Это предварительный просмотр — бронирование откроется позже.",
};

type Mode = "3d" | "2d";
const MODE_KEY = "hallMode";

function webglAvailable() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}

function initialMode(): { mode: Mode; forced: boolean } {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(MODE_KEY);
  } catch {}
  if (saved === "2d" || !webglAvailable()) return { mode: "2d", forced: false };
  return { mode: "3d", forced: saved === "3d" };
}

type Props = { me: Me; data: PublicSeatMap | null; offline: boolean; refresh: () => void; active: boolean; focusMine: number };

export function Seating({ me, data, offline, refresh, active, focusMine }: Props) {
  const [{ mode, forced }, setMode] = useState(initialMode);
  const [fallback, setFallback] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [walking, setWalking] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [firstName, setFirstName] = useState(me.firstName);
  const [lastName, setLastName] = useState(me.lastName);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // Выбранное место могли занять, пока человек вводил имя — тогда выбор сбрасывается сам.
  const selectedStatus = selected ? data?.seats.find((s) => s.id === selected)?.status : undefined;
  const activeSeat = selectedStatus === "free" ? selected : null;
  const lostSeat = !!selected && (selectedStatus === "taken" || selectedStatus === "reserved");

  const statuses = useMemo(() => {
    const m: Record<string, SeatVisual> = {};
    data?.seats.forEach((s) => (m[s.id] = s.status));
    if (activeSeat) m[activeSeat] = "selected";
    return m;
  }, [data, activeSeat]);

  if (!me.seating) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center px-8 pb-(--tabbar) text-center">
        <h1 className="font-display text-[22px] font-medium">Рассадка для участников канала</h1>
        <p className="mt-2 max-w-xs text-[15px] leading-relaxed text-soft">Вступите в закрытый канал мероприятия и откройте приложение снова. Ссылку даст организатор.</p>
      </div>
    );
  }
  if (!data) return <MapLoading text={offline ? "Нет соединения. Пробуем подключиться снова…" : undefined} />;

  const booking = data.myBooking;
  const canBook = data.state === "OPEN" && !booking && !me.preview;
  const seat = activeSeat ? SEATS.find((s) => s.id === activeSeat) : null;
  const shownError = error ?? (lostSeat ? BOOK_ERRORS.taken : null);

  const switchMode = (next: Mode) => {
    haptic("select");
    setFallback(null);
    setViewing(null);
    setWalking(false);
    setMode({ mode: next, forced: true });
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {}
  };

  const onSeatTap = (id: string) => {
    setError(null);
    setInfo(null);
    const s = data.seats.find((x) => x.id === id);
    const geo = SEATS.find((x) => x.id === id)!;
    const where = `Стол ${geo.tableNumber} · Место ${geo.seatNumber}`;
    haptic("tap");
    if (s?.status === "taken") setInfo(s.name ? `${where} — ${s.name}` : `${where} — занято`);
    if (s?.status === "reserved") setInfo(`${where} — резерв организатора`);
    if (s?.status === "mine") setInfo(`${where} — ваше место`);
    // До открытия рассадки выбор нужен, чтобы посмотреть вид с места; кнопки бронирования при этом нет
    if (booking) return;
    setSelected(s?.status === "free" ? (activeSeat === id ? null : id) : null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSeat || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const r = await tmaFetch("/api/bookings", { method: "POST", body: JSON.stringify({ seatId: activeSeat, firstName, lastName }) });
      if (r.ok) {
        haptic("success");
        setSelected(null);
        setInfo(null);
      } else {
        const { error: code } = await r.json().catch(() => ({ error: "" }));
        setError(BOOK_ERRORS[code] ?? "Что-то пошло не так. Попробуйте ещё раз.");
        haptic("error");
        if (code === "taken" || code === "reserved") setSelected(null);
      }
    } catch {
      setError("Нет соединения. Проверьте интернет и попробуйте ещё раз.");
    } finally {
      setSubmitting(false);
      refresh();
    }
  };

  const viewTarget = booking?.seatId ?? activeSeat;
  const viewButton = mode === "3d" && viewTarget && (
    <button
      type="button"
      onClick={() => {
        haptic("tap");
        setViewing(viewTarget);
      }}
      className="press inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-ivory/10 px-3.5 text-[14px] font-medium text-gold-light"
    >
      <Eye size={17} aria-hidden /> Вид на сцену
    </button>
  );

  return (
    <div className="flex h-dvh flex-col pb-[calc(var(--tabbar)+8px)]">
      <header className="z-10 flex items-center justify-between gap-3 px-4 pb-2 pt-[calc(var(--safe-top)+10px)]">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2.5 font-display text-[22px] font-medium tracking-[-0.01em]">
            Рассадка <StateBadge state={data.state} />
          </h1>
          <p className="mt-0.5 text-[13px] tabular-nums text-soft">
            Свободно {data.counts.free} · Занято {data.counts.taken + data.counts.reserved}
          </p>
        </div>
        <div role="group" aria-label="Режим схемы" className="relative flex rounded-full bg-surface p-1">
          <span
            aria-hidden
            className={`absolute inset-y-1 left-1 w-12 rounded-full bg-ivory/14 shadow-[inset_0_0.5px_0_rgb(255_255_255/0.25)] transition-transform duration-500 ease-spring ${mode === "2d" ? "translate-x-full" : ""}`}
          />
          {(["3d", "2d"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => mode !== m && switchMode(m)}
              className={`relative h-9 w-12 rounded-full text-[13px] font-semibold uppercase transition-colors ${mode === m ? "text-ivory" : "text-soft"}`}
            >
              {m}
            </button>
          ))}
        </div>
      </header>

      <div className="group relative min-h-0 flex-1">
        {mode === "3d" ? (
          <>
            <Hall3D
              statuses={statuses}
              onSeatTap={onSeatTap}
              focusSeatId={focusMine ? booking?.seatId : null}
              key={focusMine}
              viewSeatId={viewing}
              walking={walking}
              resetKey={resetKey}
              active={active}
              forced={forced}
              intro
              onFail={(reason) => {
                setViewing(null);
                setWalking(false);
                setMode({ mode: "2d", forced: false });
                setFallback(reason === "slow" ? "Включили 2D-схему: на этом устройстве 3D работает медленно." : "3D недоступно на этом устройстве. Показываем 2D-схему.");
              }}
            />
            {viewing ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-3 flex flex-col items-center gap-2">
                {!VENUE.confirmed && <p className="rounded-full bg-night/70 px-3 py-1 text-[12px] text-ivory/80">Ориентировочный вид. Проведите, чтобы осмотреться</p>}
                <GlassButton className="pointer-events-auto" onClick={() => setViewing(null)}>
                  <X size={17} aria-hidden /> Вернуться к залу
                </GlassButton>
              </div>
            ) : walking ? (
              <GlassButton className="absolute right-4 top-3" onClick={() => setWalking(false)}>
                <X size={17} aria-hidden /> Выйти
              </GlassButton>
            ) : (
              <>
              <GlassButton
                className="absolute bottom-3 left-4 group-has-data-[phase=intro]:invisible group-has-data-[phase=loading]:invisible"
                onClick={() => {
                  haptic("tap");
                  setWalking(true);
                }}
              >
                <Footprints size={17} aria-hidden /> Пройтись
              </GlassButton>
              <GlassButton aria-label="Весь зал" className="absolute bottom-3 right-4 w-11 px-0! group-has-data-[phase=intro]:invisible group-has-data-[phase=loading]:invisible" onClick={() => setResetKey((k) => k + 1)}>
                <RotateCcw size={18} aria-hidden />
              </GlassButton>
              </>
            )}
          </>
        ) : (
          <div className="h-full px-3">
            <SeatMap statuses={statuses} onSeatTap={onSeatTap} focusSeatId={booking?.seatId} />
          </div>
        )}
      </div>

      {!viewing && !walking && (
        <div className="mx-auto w-full max-w-xl space-y-2 px-4 pt-2">
          <Legend />
          {offline && <Notice tone="warn">Нет соединения — статусы мест могут быть неактуальны</Notice>}
          {fallback && <Notice tone="warn">{fallback}</Notice>}
          {shownError && <Notice tone="error">{shownError}</Notice>}
          {info && !shownError && <Notice tone="info">{info}</Notice>}

          {booking ? (
            <section className="flex items-center justify-between gap-3 rounded-3xl bg-surface px-5 py-3.5">
              <div className="min-w-0">
                <p className="text-[13px] text-soft">Ваше место</p>
                <p className="text-[18px] font-semibold">
                  Стол {booking.tableNumber} ·{" "}
                  <span className="whitespace-nowrap">Место {booking.seatNumber}</span>
                </p>
                <p className="truncate text-[12px] text-soft">
                  {booking.firstName} {booking.lastName} · {formatEventTime(booking.createdAt)}
                </p>
              </div>
              {viewButton}
            </section>
          ) : seat ? (
            <form onSubmit={submit} className="rise space-y-3 rounded-3xl bg-surface p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[18px] font-semibold">
                  Стол {seat.tableNumber} ·{" "}
                  <span className="whitespace-nowrap">Место {seat.seatNumber}</span>
                </p>
                {viewButton}
              </div>
              {!canBook && <p className="text-[14px] leading-snug text-soft">{me.preview || data.state === "WAITING" ? "Занять место можно будет, когда организатор откроет рассадку." : "Бронирование закрыто."}</p>}
              {canBook && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <Input label="Имя" value={firstName} onChange={setFirstName} autoComplete="given-name" />
                    <Input label="Фамилия" value={lastName} onChange={setLastName} autoComplete="family-name" />
                  </div>
                  <PrimaryButton type="submit" disabled={submitting || !firstName.trim() || !lastName.trim()}>
                    {submitting ? "Занимаем…" : "Занять это место"}
                  </PrimaryButton>
                  <p className="text-center text-[12px] text-soft">После подтверждения место меняет только организатор</p>
                </>
              )}
            </form>
          ) : (
            <Notice>
              {me.preview
                ? "Предварительный просмотр зала. Бронирование откроется позже."
                : data.state === "WAITING"
                  ? "Бронирование ещё не открыто. Зал можно осмотреть."
                  : data.state === "CLOSED"
                    ? "Бронирование закрыто."
                    : "Нажмите на стол, затем выберите свободный стул."}
            </Notice>
          )}
        </div>
      )}
    </div>
  );
}

function MapLoading({ text = "Готовим зал…" }: { text?: string }) {
  return (
    <div className="flex h-full min-h-64 flex-col items-center justify-center gap-3 text-[14px] text-soft">
      <span aria-hidden className="h-7 w-7 animate-spin rounded-full border-2 border-ivory/15 border-t-gold" />
      {text}
    </div>
  );
}

function Input(props: { label: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] text-soft">{props.label}</span>
      <input
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        maxLength={50}
        required
        autoComplete={props.autoComplete}
        className="h-11 w-full rounded-xl bg-raised px-3.5 text-[16px] text-ivory outline-none ring-gold/70 focus:ring-2"
      />
    </label>
  );
}
