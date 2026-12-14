"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Legend, SeatMap, type SeatVisual } from "@/components/seat-map";
import { STATE_LABEL, StateBadge } from "@/components/ui";
import type { AdminSeat, Participant } from "@/lib/booking/admin";
import type { BookingState } from "@/generated/prisma/enums";
import { SEATS } from "@/lib/hall-layout";
import { formatEventTime } from "@/lib/time";
import { usePolling } from "@/lib/use-polling";
import { confirmAction, getInitData, getWebApp } from "@/lib/telegram/webapp-client";
import { DEFAULT_POST_TEXT, POST_BUTTON_TEXT } from "@/lib/channel-post-text";

type Overview = {
  state: BookingState;
  counts: { total: number; free: number; taken: number; reserved: number };
  seats: AdminSeat[];
};

const ERRORS: Record<string, string> = {
  taken: "Это место уже занято.",
  reserved: "Это место зарезервировано.",
  not_found: "Бронь не найдена — возможно, её уже отменили.",
  unknown_seat: "Такого места нет.",
  bot_blocked: "Откройте чат с ботом и нажмите «Запустить», затем повторите.",
  channel_not_set: "Не задан ID канала (TELEGRAM_CHANNEL_ID в Vercel).",
  bot_no_rights: "Бот не может публиковать в канал: дайте ему право «Публикация сообщений».",
  send_failed: "Telegram не принял файл. Попробуйте ещё раз.",
};

class Unauthorized extends Error {}

/** Админка открыта внутри Telegram — авторизация по initData, без входа через сайт. */
const inTelegram = () => !!getInitData();

async function api(path: string, init?: RequestInit) {
  const headers = new Headers();
  if (init?.body) headers.set("Content-Type", "application/json");
  const initData = getInitData();
  if (initData) headers.set("Authorization", `tma ${initData}`);
  const r = await fetch(path, { ...init, cache: "no-store", headers });
  if (r.status === 401) throw new Unauthorized();
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(ERRORS[body.error] ?? "Не удалось выполнить действие.");
  return body;
}

export function AdminApp() {
  const [authed, setAuthed] = useState<boolean | null>(null);

  useEffect(() => {
    const wa = getWebApp();
    wa?.ready();
    wa?.expand();
    api("/api/admin/overview")
      .then(() => setAuthed(true))
      .catch(() => setAuthed(false));
  }, []);

  if (authed === null) return <p className="p-10 text-center text-stone-500">Загрузка…</p>;
  if (!authed && inTelegram()) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-2 px-8 text-center">
        <h1 className="text-lg font-semibold">Нет прав администратора</h1>
        <p className="max-w-xs text-sm text-stone-500">Этот Telegram-аккаунт не входит в список администраторов.</p>
      </main>
    );
  }
  if (!authed) return <Login onSuccess={() => setAuthed(true)} />;
  return <Dashboard onLogout={() => setAuthed(false)} />;
}

function Login({ onSuccess }: { onSuccess: () => void }) {
  const [login, setLogin] = useState<{ nonce: string; link: string; qr: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  // 1. Получаем ссылку в бота и рисуем QR-код
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch("/api/admin/login/start", { method: "POST" });
        if (!r.ok) throw new Error();
        const { nonce, link } = await r.json();
        const qr = await QRCode.toString(link, { type: "svg", margin: 0, color: { dark: "#1c1917", light: "#ffffff" } });
        if (!cancelled) setLogin({ nonce, link, qr });
      } catch {
        if (!cancelled) setError("Не удалось начать вход. Обновите страницу.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  // 2. Ждём подтверждения в боте
  useEffect(() => {
    if (!login) return;
    const timer = setInterval(async () => {
      const r = await fetch("/api/admin/login/poll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nonce: login.nonce }),
      }).catch(() => null);
      const body = r?.ok ? await r.json() : null;
      if (body?.status === "approved") onSuccess();
      if (body?.status === "expired") {
        setLogin(null);
        setAttempt((a) => a + 1); // ссылка устарела — новая
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [login, onSuccess]);

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-8 text-center">
        <h1 className="text-xl font-semibold">Управление рассадкой</h1>
        <p className="mt-1 text-sm text-stone-500">Вход для администраторов</p>

        <div className="mx-auto mt-6 hidden h-48 w-48 items-center justify-center sm:flex">
          {login ? (
            <div aria-label="QR-код для входа" className="h-48 w-48" dangerouslySetInnerHTML={{ __html: login.qr }} />
          ) : (
            <div className="h-48 w-48 animate-pulse rounded-lg bg-stone-100" />
          )}
        </div>
        <p className="mt-4 hidden text-sm text-stone-600 sm:block">
          Отсканируйте камерой телефона и нажмите «Подтвердить вход» в боте.
        </p>

        <a
          href={login?.link}
          target="_blank"
          rel="noreferrer"
          aria-disabled={!login}
          className={`mt-5 flex h-11 items-center justify-center rounded-lg text-[15px] font-medium sm:mt-4 sm:h-auto sm:text-sm ${
            login ? "" : "pointer-events-none opacity-40"
          } bg-stone-900 text-white sm:bg-transparent sm:text-stone-500 sm:underline`}
        >
          <span className="sm:hidden">Войти через Telegram</span>
          <span className="hidden sm:inline">или открыть Telegram на этом компьютере</span>
        </a>

        {error && <p className="mt-4 text-sm text-red-700">{error}</p>}
      </div>
    </main>
  );
}

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const loadOverview = useCallback(async () => {
    try {
      return (await api("/api/admin/overview")) as Overview;
    } catch (e) {
      if (e instanceof Unauthorized) onLogout();
      throw e;
    }
  }, [onLogout]);
  const { data, offline, refresh } = usePolling(loadOverview, 5000);

  const [query, setQuery] = useState("");
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [moving, setMoving] = useState<Participant | null>(null);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // список участников перезагружаем при изменении брони или поискового запроса
  const takenKey = data?.seats.filter((s) => s.status === "taken").map((s) => `${s.id}:${s.bookingId}`).join(",");
  useEffect(() => {
    const t = setTimeout(() => {
      api(`/api/admin/participants?q=${encodeURIComponent(query)}`).then(setParticipants).catch(() => {});
    }, 200);
    return () => clearTimeout(t);
  }, [query, takenKey]);

  const allByseat = useMemo(() => new Map(participants.map((p) => [p.seatId, p])), [participants]);
  const seatInfo = selected ? data?.seats.find((s) => s.id === selected) : null;
  const seatGeo = selected ? SEATS.find((s) => s.id === selected) : null;

  const statuses = useMemo(() => {
    const m: Record<string, SeatVisual> = {};
    data?.seats.forEach((s) => (m[s.id] = s.status));
    if (moving) m[moving.seatId] = "mine";
    if (selected && !moving) m[selected] = "selected";
    return m;
  }, [data, selected, moving]);

  const titles = useMemo(() => {
    const t: Record<string, string> = {};
    data?.seats.forEach((s) => {
      if (s.name) t[s.id] = s.name;
      else if (s.note) t[s.id] = `Резерв: ${s.note}`;
    });
    return t;
  }, [data]);

  if (!data) return <p className="p-10 text-center text-stone-500">{offline ? "Нет соединения…" : "Загрузка…"}</p>;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
      setMessage({ tone: "ok", text: ok });
    } catch (e) {
      if (e instanceof Unauthorized) return onLogout();
      setMessage({ tone: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const onSeatTap = (id: string) => {
    const s = data.seats.find((x) => x.id === id);
    if (moving) {
      if (s?.status !== "free") return setMessage({ tone: "error", text: "Выберите свободное место." });
      const m = moving;
      setMoving(null);
      setSelected(id);
      return run(
        () => api(`/api/admin/bookings/${m.bookingId}`, { method: "PATCH", body: JSON.stringify({ seatId: id }) }),
        `${m.firstName} ${m.lastName} → ${label(id)}`,
      );
    }
    setMessage(null);
    setNote("");
    setSelected(selected === id ? null : id);
  };

  const setState = async (state: BookingState) => {
    if (state === data.state) return;
    if (!(await confirmAction(`Перевести бронирование в состояние «${STATE_LABEL[state]}»?`))) return;
    run(() => api("/api/admin/state", { method: "POST", body: JSON.stringify({ state }) }), `Состояние: ${STATE_LABEL[state]}`);
  };

  const selectedParticipant = selected ? allByseat.get(selected) : undefined;

  return (
    <main className="mx-auto max-w-7xl p-4 lg:p-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold tracking-tight">Управление рассадкой</h1>
          <StateBadge state={data.state} />
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-stone-300 bg-white p-0.5">
            {(["WAITING", "OPEN", "CLOSED"] as const).map((s) => (
              <button
                key={s}
                onClick={() => setState(s)}
                disabled={busy}
                className={`rounded-md px-3 py-1.5 text-sm ${data.state === s ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-100"}`}
              >
                {STATE_LABEL[s]}
              </button>
            ))}
          </div>
          {!inTelegram() && <button
            onClick={() => fetch("/api/admin/logout", { method: "POST" }).then(onLogout)}
            className="rounded-lg px-3 py-1.5 text-sm text-stone-500 hover:bg-stone-100"
          >
            Выйти
          </button>}
        </div>
      </header>

      {offline && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Нет соединения — данные могут быть неактуальны</p>}

      <section className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Всего мест" value={data.counts.total} />
        <Stat label="Забронировано" value={data.counts.taken} />
        <Stat label="Свободно" value={data.counts.free} />
        <Stat label="Резерв" value={data.counts.reserved} />
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="space-y-2 lg:sticky lg:top-4 lg:self-start">
          <div className="h-[62vh] min-h-[380px]">
            <SeatMap statuses={statuses} onSeatTap={onSeatTap} titles={titles} focusSeatId={selected} />
          </div>
          <Legend admin />
        </div>

        <div className="space-y-4">
          {message && (
            <p className={`rounded-lg px-3 py-2 text-sm ${message.tone === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>
              {message.text}
            </p>
          )}

          {moving ? (
            <Panel>
              <p className="text-sm text-stone-500">Перенос</p>
              <p className="font-semibold">
                {moving.firstName} {moving.lastName} · {label(moving.seatId)}
              </p>
              <p className="mt-1 text-sm text-stone-600">Нажмите на свободное место на схеме.</p>
              <button onClick={() => setMoving(null)} className="mt-3 text-sm text-stone-500 underline">
                Отмена
              </button>
            </Panel>
          ) : seatInfo && seatGeo ? (
            <Panel>
              <p className="text-sm text-stone-500">
                Стол {seatGeo.tableNumber} · Место {seatGeo.seatNumber}
              </p>
              {seatInfo.status === "taken" && (
                <>
                  <p className="text-lg font-semibold">{seatInfo.name}</p>
                  {selectedParticipant && (
                    <p className="text-sm text-stone-500">Забронировано {formatEventTime(selectedParticipant.createdAt)}</p>
                  )}
                  <div className="mt-3 flex gap-2">
                    <Btn disabled={busy || !selectedParticipant} onClick={() => selectedParticipant && setMoving(selectedParticipant)}>
                      Перенести
                    </Btn>
                    <Btn
                      danger
                      disabled={busy}
                      onClick={async () => {
                        if (!(await confirmAction(`Отменить бронь: ${seatInfo.name}?`))) return;
                        run(() => api(`/api/admin/bookings/${seatInfo.bookingId}`, { method: "DELETE" }), "Бронь отменена");
                      }}
                    >
                      Отменить бронь
                    </Btn>
                  </div>
                </>
              )}
              {seatInfo.status === "free" && (
                <div className="mt-2 flex gap-2">
                  <input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={80}
                    placeholder="Для кого (необязательно)"
                    className="h-10 min-w-0 flex-1 rounded-lg border border-stone-300 px-3 text-sm outline-none focus:border-stone-500"
                  />
                  <Btn
                    disabled={busy}
                    onClick={() =>
                      run(
                        () => api(`/api/admin/seats/${seatInfo.id}`, { method: "POST", body: JSON.stringify({ note }) }),
                        "Место зарезервировано",
                      )
                    }
                  >
                    Зарезервировать
                  </Btn>
                </div>
              )}
              {seatInfo.status === "reserved" && (
                <>
                  <p className="font-semibold">Резерв{seatInfo.note ? `: ${seatInfo.note}` : ""}</p>
                  <div className="mt-3">
                    <Btn disabled={busy} onClick={() => run(() => api(`/api/admin/seats/${seatInfo.id}`, { method: "DELETE" }), "Резерв снят")}>
                      Снять резерв
                    </Btn>
                  </div>
                </>
              )}
            </Panel>
          ) : (
            <Panel>
              <p className="text-sm text-stone-500">Выберите место на схеме или участника в списке.</p>
            </Panel>
          )}

          <Panel>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h2 className="mr-auto font-semibold">Участники</h2>
              {(["xlsx", "pdf"] as const).map((format) =>
                inTelegram() ? (
                  <button
                    key={format}
                    disabled={busy}
                    onClick={() =>
                      run(
                        () => api("/api/admin/export/send", { method: "POST", body: JSON.stringify({ format }) }),
                        "Файл отправлен вам в чат с ботом",
                      )
                    }
                    className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm hover:bg-stone-50 disabled:opacity-40"
                  >
                    {format === "xlsx" ? "Excel" : "PDF"}
                  </button>
                ) : (
                  <a
                    key={format}
                    href={`/api/admin/export?format=${format}`}
                    className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm hover:bg-stone-50"
                  >
                    {format === "xlsx" ? "Excel" : "PDF"}
                  </a>
                ),
              )}
            </div>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по имени и фамилии"
              className="mb-2 h-10 w-full rounded-lg border border-stone-300 px-3 text-sm outline-none focus:border-stone-500"
            />
            <div className="max-h-[50vh] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-white text-left text-stone-500">
                  <tr>
                    <th className="py-2 pr-2 font-normal">Имя и фамилия</th>
                    <th className="py-2 pr-2 font-normal">Стол</th>
                    <th className="py-2 pr-2 font-normal">Место</th>
                    <th className="py-2 font-normal">Время</th>
                  </tr>
                </thead>
                <tbody>
                  {participants.map((p) => (
                    <tr
                      key={p.bookingId}
                      onClick={() => {
                        setMoving(null);
                        setSelected(p.seatId);
                      }}
                      className={`cursor-pointer border-t border-stone-100 hover:bg-stone-50 ${selected === p.seatId ? "bg-amber-50" : ""}`}
                    >
                      <td className="py-2 pr-2">
                        {p.firstName} {p.lastName}
                      </td>
                      <td className="py-2 pr-2 tabular-nums">{p.tableNumber}</td>
                      <td className="py-2 pr-2 tabular-nums">{p.seatNumber}</td>
                      <td className="py-2 text-stone-500 tabular-nums">{formatEventTime(p.createdAt).slice(0, -3)}</td>
                    </tr>
                  ))}
                  {participants.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-stone-400">
                        {query ? "Никого не нашли" : "Пока нет бронирований"}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Panel>
          <ChannelPostPanel state={data.state} onDone={refresh} />
        </div>
      </div>
    </main>
  );
}

function ChannelPostPanel({ state, onDone }: { state: BookingState; onDone: () => void }) {
  const [text, setText] = useState(DEFAULT_POST_TEXT);
  const [openBooking, setOpenBooking] = useState(true);
  const [lastPostAt, setLastPostAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    api("/api/admin/channel-post").then((r) => setLastPostAt(r.lastPostAt)).catch(() => {});
  }, []);

  const publish = async () => {
    const extra = openBooking && state !== "OPEN" ? " и откроет бронирование" : "";
    const again = lastPostAt ? `\nПост уже публиковался ${formatEventTime(lastPostAt)}.` : "";
    if (!(await confirmAction(`Бот опубликует пост в канал${extra}. Продолжить?${again}`))) return;
    setBusy(true);
    setMessage(null);
    try {
      await api("/api/admin/channel-post", { method: "POST", body: JSON.stringify({ text, openBooking }) });
      setLastPostAt(new Date().toISOString());
      setMessage({ tone: "ok", text: "Пост опубликован в канале" });
    } catch (e) {
      setMessage({ tone: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
      onDone();
    }
  };

  return (
    <Panel>
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">Пост в канал</h2>
        {lastPostAt && <span className="text-[12px] text-stone-500">Опубликован {formatEventTime(lastPostAt).slice(0, -3)}</span>}
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={3000}
        rows={7}
        aria-label="Текст поста"
        className="w-full resize-y rounded-lg border border-stone-300 p-3 text-sm leading-relaxed outline-none focus:border-stone-500"
      />
      <div className="mt-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-center text-sm font-medium text-stone-700">
        {POST_BUTTON_TEXT}
      </div>
      <p className="mt-1 text-center text-[12px] text-stone-400">Кнопка под постом откроет схему зала</p>
      <label className="mt-3 flex items-center gap-2 text-sm text-stone-700">
        <input type="checkbox" checked={openBooking} onChange={(e) => setOpenBooking(e.target.checked)} className="h-4 w-4" />
        Сразу открыть бронирование
      </label>
      {message && (
        <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${message.tone === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>
          {message.text}
        </p>
      )}
      <div className="mt-3">
        <Btn onClick={publish} disabled={busy || !text.trim()}>
          {busy ? "Публикуем…" : "Опубликовать в канал"}
        </Btn>
      </div>
    </Panel>
  );
}

function label(seatId: string) {
  const s = SEATS.find((x) => x.id === seatId);
  return s ? `стол ${s.tableNumber}, место ${s.seatNumber}` : seatId;
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-stone-200 bg-white px-4 py-3">
      <p className="text-[13px] text-stone-500">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return <section className="rounded-xl border border-stone-200 bg-white p-4">{children}</section>;
}

function Btn({ children, onClick, disabled, danger }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`h-10 shrink-0 rounded-lg px-4 text-sm font-medium disabled:opacity-40 ${
        danger ? "border border-red-200 text-red-700 hover:bg-red-50" : "bg-stone-900 text-white"
      }`}
    >
      {children}
    </button>
  );
}
