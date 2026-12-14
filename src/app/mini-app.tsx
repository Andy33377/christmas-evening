"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Legend, SeatMap, type SeatVisual } from "@/components/seat-map";
import { StateBadge } from "@/components/ui";
import type { PublicSeatMap } from "@/lib/booking/service";
import { SEATS } from "@/lib/hall-layout";
import { formatEventTime } from "@/lib/time";
import { getInitData, getStartParam, getWebApp, tmaFetch } from "@/lib/telegram/webapp-client";
import { usePolling } from "@/lib/use-polling";

type Access =
  | { kind: "loading" }
  | { kind: "checking" }
  | { kind: "error"; title: string; text: string }
  | { kind: "ready"; firstName: string; lastName: string; preview: boolean };

const POLL_MS = 4000;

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

export function MiniApp() {
  const [access, setAccess] = useState<Access>({ kind: "loading" });
  const router = useRouter();

  useEffect(() => {
    const wa = getWebApp();
    wa?.ready();
    wa?.expand();
    wa?.disableVerticalSwipes?.();

    // Ссылка для администраторов: t.me/<бот>/seats?startapp=admin
    if (getStartParam() === "admin") {
      getInitData(); // сохранить initData до перехода
      router.replace("/admin");
      return;
    }

    (async () => {
      // При наплыве Telegram может попросить подождать — переспрашиваем сами, человек видит «Проверяем доступ…»
      let res: Response | null = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        res = await tmaFetch("/api/me").catch(() => null);
        if (res && res.status !== 503) break;
        if (attempt === 0) setAccess({ kind: "checking" });
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
      if (!res) return setAccess({ kind: "error", title: "Нет соединения", text: "Проверьте интернет и откройте приложение снова." });
      if (res.ok) {
        const me = await res.json();
        const u = wa?.initDataUnsafe?.user;
        return setAccess({
          kind: "ready",
          firstName: me.firstName || u?.first_name || "",
          lastName: me.lastName || u?.last_name || "",
          preview: !!me.preview,
        });
      }
      if (res.status === 401) {
        return setAccess({
          kind: "error",
          title: "Откройте через Telegram",
          text: getInitData() ? "Сессия устарела. Закройте и откройте приложение снова." : "Приложение работает только внутри Telegram — по кнопке в закрытом канале.",
        });
      }
      if (res.status === 403) return setAccess({ kind: "error", title: "Нет доступа", text: "Приложение доступно только участникам закрытого канала." });
      setAccess({ kind: "error", title: "Не удалось проверить доступ", text: "Telegram временно недоступен. Попробуйте через минуту." });
    })();
  }, [router]);

  if (access.kind === "loading") return <Centered title="Загрузка…" />;
  if (access.kind === "checking") return <Centered title="Проверяем доступ…" text="Сейчас много желающих, это займёт несколько секунд." />;
  if (access.kind === "error") return <Centered title={access.title} text={access.text} />;
  return <Booking defaultFirst={access.firstName} defaultLast={access.lastName} preview={access.preview} />;
}

function Booking({ defaultFirst, defaultLast, preview }: { defaultFirst: string; defaultLast: string; preview: boolean }) {
  const { data, offline, refresh } = usePolling<PublicSeatMap>(async () => {
    const r = await tmaFetch("/api/seats");
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }, POLL_MS);

  const [selected, setSelected] = useState<string | null>(null);
  const [firstName, setFirstName] = useState(defaultFirst);
  const [lastName, setLastName] = useState(defaultLast);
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

  if (!data) return <Centered title={offline ? "Нет соединения" : "Загрузка…"} text={offline ? "Пробуем подключиться снова…" : undefined} />;

  const canBook = data.state === "OPEN" && !data.myBooking && !preview;
  const seat = activeSeat ? SEATS.find((s) => s.id === activeSeat) : null;
  const shownError = error ?? (lostSeat ? BOOK_ERRORS.taken : null);

  const onSeatTap = (id: string) => {
    setError(null);
    setInfo(null);
    const seatInfo = data.seats.find((s) => s.id === id);
    const geo = SEATS.find((s) => s.id === id)!;
    const where = `Стол ${geo.tableNumber} · Место ${geo.seatNumber}`;
    // Кто где сидит — видно всегда, даже если бронировать уже нельзя
    if (seatInfo?.status === "taken") setInfo(seatInfo.name ? `${where} — ${seatInfo.name}` : `${where} — занято`);
    if (seatInfo?.status === "reserved") setInfo(`${where} — резерв`);
    if (seatInfo?.status === "mine") setInfo(`${where} — ваше место`);
    if (!canBook) return;
    setSelected(seatInfo?.status === "free" ? (activeSeat === id ? null : id) : null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSeat || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const r = await tmaFetch("/api/bookings", {
        method: "POST",
        body: JSON.stringify({ seatId: activeSeat, firstName, lastName }),
      });
      if (r.ok) {
        getWebApp()?.HapticFeedback?.notificationOccurred("success");
        setSelected(null);
      } else {
        const { error: code } = await r.json().catch(() => ({ error: "" }));
        setError(BOOK_ERRORS[code] ?? "Что-то пошло не так. Попробуйте ещё раз.");
        getWebApp()?.HapticFeedback?.notificationOccurred("error");
        if (code === "taken" || code === "reserved") setSelected(null);
      }
    } catch {
      setError("Нет соединения. Проверьте интернет и попробуйте ещё раз.");
    } finally {
      setSubmitting(false);
      refresh();
    }
  };

  return (
    <main className="mx-auto flex h-dvh max-w-xl flex-col gap-3 px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[19px] font-semibold tracking-tight text-stone-900">Рождественский вечер</h1>
          <p className="mt-0.5 text-[13px] text-stone-500">
            Свободно {data.counts.free} · Занято {data.counts.taken + data.counts.reserved}
          </p>
        </div>
        <StateBadge state={data.state} />
      </header>

      {offline && <Notice tone="warn">Нет соединения — статусы мест могут быть неактуальны</Notice>}

      <div className="min-h-0 flex-1">
        <SeatMap statuses={statuses} onSeatTap={onSeatTap} focusSeatId={data.myBooking?.seatId} />
      </div>

      <Legend />

      {shownError && <Notice tone="error">{shownError}</Notice>}
      {info && !shownError && <Notice tone="info">{info}</Notice>}

      {data.myBooking ? (
        <section className="rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-3">
          <p className="text-[13px] text-blue-900/70">Ваше место</p>
          <p className="text-lg font-semibold text-blue-950">
            Стол {data.myBooking.tableNumber} · Место {data.myBooking.seatNumber}
          </p>
          <p className="text-[13px] text-blue-900/70">
            {data.myBooking.firstName} {data.myBooking.lastName} · {formatEventTime(data.myBooking.createdAt)}
          </p>
        </section>
      ) : preview ? (
        <Notice>Предварительный просмотр схемы зала. Бронирование откроется позже.</Notice>
      ) : data.state === "WAITING" ? (
        <Notice>Бронирование ещё не открыто. Схема доступна для просмотра.</Notice>
      ) : data.state === "CLOSED" ? (
        <Notice>Бронирование закрыто.</Notice>
      ) : seat ? (
        <form onSubmit={submit} className="space-y-2.5 rounded-xl border border-stone-200 bg-white p-3">
          <p className="text-base font-semibold text-stone-900">
            Стол {seat.tableNumber} · Место {seat.seatNumber}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Input label="Имя" value={firstName} onChange={setFirstName} autoComplete="given-name" />
            <Input label="Фамилия" value={lastName} onChange={setLastName} autoComplete="family-name" />
          </div>
          <button
            type="submit"
            disabled={submitting || !firstName.trim() || !lastName.trim()}
            className="h-11 w-full rounded-lg bg-stone-900 text-[15px] font-medium text-white transition-opacity disabled:opacity-40"
          >
            {submitting ? "Бронируем…" : "Подтвердить бронирование"}
          </button>
        </form>
      ) : (
        <Notice>Нажмите на стол, затем выберите свободный стул. На занятом стуле видно, кто там сидит.</Notice>
      )}
    </main>
  );
}

function Input(props: { label: string; value: string; onChange: (v: string) => void; autoComplete: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] text-stone-500">{props.label}</span>
      <input
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        maxLength={50}
        required
        autoComplete={props.autoComplete}
        className="h-11 w-full rounded-lg border border-stone-300 bg-white px-3 text-[16px] text-stone-900 outline-none focus:border-stone-500"
      />
    </label>
  );
}

function Notice({ children, tone }: { children: React.ReactNode; tone?: "error" | "warn" | "info" }) {
  const cls =
    tone === "error"
      ? "border-red-200 bg-red-50 text-red-800"
      : tone === "warn"
        ? "border-amber-200 bg-amber-50 text-amber-900"
        : tone === "info"
          ? "border-stone-300 bg-white text-stone-900 font-medium"
          : "border-stone-200 bg-white text-stone-600";
  return <p className={`rounded-xl border px-4 py-3 text-center text-[14px] ${cls}`}>{children}</p>;
}

function Centered({ title, text }: { title: string; text?: string }) {
  return (
    <main className="flex h-dvh flex-col items-center justify-center gap-2 px-8 text-center">
      <h1 className="text-lg font-semibold text-stone-900">{title}</h1>
      {text && <p className="max-w-xs text-[14px] text-stone-500">{text}</p>}
    </main>
  );
}
