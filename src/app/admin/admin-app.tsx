"use client";

import { useCallback, useEffect, useState } from "react";
import { Armchair, Download, Gamepad2, Gift, LayoutGrid, LogOut, Megaphone, MessageCircle, Settings, Users, X } from "lucide-react";
import QRCode from "qrcode";
import { TabBar } from "@/components/app/glass-tab-bar";
import { Centered, Notice, StateBadge } from "@/components/ui";
import { EVENT_DATE_LABEL, EVENT_TIME_LABEL } from "@/lib/time";
import { usePolling } from "@/lib/use-polling";
import { getWebApp, haptic, openFullscreen } from "@/lib/telegram/webapp-client";
import { api, inTelegram, Unauthorized } from "./api";
import { AdminContext, IconTile, Loading, Overlay, useAdmin, type Overview, type SectionId } from "./kit";
import { AnnouncementsSection } from "./sections/announcements";
import { CommsSection } from "./sections/comms";
import { ExportSection } from "./sections/export";
import { FriendSection } from "./sections/friend";
import { GameSection } from "./sections/game";
import { GuestsSection } from "./sections/guests";
import { OverviewSection } from "./sections/overview";
import { SeatingSection } from "./sections/seating";
import { SettingsSection } from "./sections/settings";

const SECTIONS: { id: SectionId; label: string; icon: typeof Users; view: () => React.ReactNode }[] = [
  { id: "overview", label: "Обзор", icon: LayoutGrid, view: OverviewSection },
  { id: "guests", label: "Участники", icon: Users, view: GuestsSection },
  { id: "seating", label: "Рассадка", icon: Armchair, view: SeatingSection },
  { id: "friend", label: "Тайный друг", icon: Gift, view: FriendSection },
  { id: "comms", label: "Сообщения", icon: MessageCircle, view: CommsSection },
  { id: "game", label: "Игра", icon: Gamepad2, view: GameSection },
  { id: "announcements", label: "Объявления", icon: Megaphone, view: AnnouncementsSection },
  { id: "export", label: "Экспорт", icon: Download, view: ExportSection },
  { id: "settings", label: "Настройки", icon: Settings, view: SettingsSection },
];

// Первые пять разделов — в нижней панели, остальные — в меню
const DOCK = SECTIONS.slice(0, 5).map(({ id, label, icon: Icon }) => ({ id, label, Icon }));

export function AdminApp() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const logout = useCallback(() => setAuthed(false), []);
  const login = useCallback(() => setAuthed(true), []);

  useEffect(() => {
    const wa = getWebApp();
    wa?.ready();
    wa?.expand();
    openFullscreen();
    api("overview").then(login, logout);
  }, [login, logout]);

  if (authed === null) return <Loading />;
  if (authed) return <Dashboard onLogout={logout} />;
  return inTelegram() ? <Centered title="Нет прав администратора" text="Этот Telegram-аккаунт не входит в список администраторов." /> : <Login onSuccess={login} />;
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
      <div className="w-full max-w-sm rounded-3xl bg-surface p-8 text-center">
        <h1 className="text-xl font-semibold">Рождественский вечер</h1>
        <p className="mt-1 text-sm text-soft">Вход для администраторов</p>

        <div className="mx-auto mt-6 hidden h-56 w-56 items-center justify-center rounded-2xl bg-white p-4 sm:flex">
          {login ? (
            <div aria-label="QR-код для входа" className="h-48 w-48" dangerouslySetInnerHTML={{ __html: login.qr }} />
          ) : (
            <div className="h-48 w-48 animate-pulse rounded-lg bg-black/10" />
          )}
        </div>
        <p className="mt-4 hidden text-sm text-soft sm:block">
          Отсканируйте камерой телефона и нажмите «Подтвердить вход» в боте.
        </p>

        <a
          href={login?.link}
          target="_blank"
          rel="noreferrer"
          aria-disabled={!login}
          className={`mt-5 flex h-11 items-center justify-center rounded-xl text-[15px] sm:mt-4 sm:h-auto sm:text-sm ${
            login ? "" : "pointer-events-none opacity-40"
          } bg-gold font-semibold text-night sm:bg-transparent sm:font-normal sm:text-soft sm:underline`}
        >
          <span className="sm:hidden">Войти через Telegram</span>
          <span className="hidden sm:inline">или открыть Telegram на этом компьютере</span>
        </a>

        {error && <p className="mt-4 text-sm text-[#f3b4b4]">{error}</p>}
      </div>
    </main>
  );
}

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [section, setSection] = useState<SectionId>("overview");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const load = useCallback(
    () =>
      api<Overview>("overview").catch((e) => {
        if (e instanceof Unauthorized) onLogout();
        throw e;
      }),
    [onLogout],
  );
  const { data, offline, refresh } = usePolling(load, 5000);

  // Крупный заголовок уезжает вверх — его место занимает маленький в шапке
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 44);
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), message.ok ? 4500 : 9000);
    return () => clearTimeout(t);
  }, [message]);

  if (!data) return <Loading offline={offline} />;

  const run = async (fn: () => Promise<unknown>, ok: string | ((r: never) => string)) => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await fn();
      const text = typeof ok === "string" ? ok : ok(r as never);
      if (text) {
        setMessage({ ok: true, text });
        haptic("success");
      }
      return true;
    } catch (e) {
      if (e instanceof Unauthorized) onLogout();
      else {
        setMessage({ ok: false, text: e instanceof TypeError ? "Нет соединения. Проверьте интернет и повторите." : (e as Error).message });
        haptic("error");
      }
      return false;
    } finally {
      setBusy(false);
      refresh();
    }
  };
  const go = (s: SectionId) => {
    setMessage(null);
    setSection(s);
    window.scrollTo(0, 0);
  };
  const viewer = data.role === "VIEWER"; // видит только «Обзор»; остальное закрыто и на сервере
  const { label: title, view: View } = SECTIONS.find((s) => s.id === section)!;

  return (
    <AdminContext value={{ overview: data, run, busy, go, logout: onLogout, refresh }}>
      <header className={`sticky top-0 z-20 pt-(--safe-top) transition-colors duration-300 ${scrolled ? "bg-night/75 shadow-[0_0.5px_0_rgb(255_255_255/0.12)] backdrop-blur-xl backdrop-saturate-150" : ""}`}>
        <div className="mx-auto grid h-14 max-w-5xl grid-cols-[1fr_auto_1fr] items-center gap-3 px-4">
          <button type="button" aria-label="Меню" aria-expanded={menu} onClick={() => setMenu(true)} className="glass press flex h-11 w-11 flex-col items-center justify-center gap-[5px] rounded-full">
            <span aria-hidden className="h-[2px] w-[18px] rounded-full bg-ivory" />
            <span aria-hidden className="mr-[6px] h-[2px] w-[12px] rounded-full bg-ivory" />
          </button>
          <span aria-hidden className={`text-[17px] font-semibold transition-opacity duration-200 ${scrolled ? "" : "opacity-0"}`}>
            {title}
          </span>
          <span className="justify-self-end">
            <StateBadge state={data.state} />
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pb-[calc(var(--tabbar)+28px)]">
        <h1 className="px-1 pb-4 pt-1 text-[34px] font-bold leading-tight tracking-[-0.025em]">{title}</h1>
        {offline && <div className="mb-4"><Notice tone="warn">Нет соединения. Данные могут быть неактуальны.</Notice></div>}
        <div key={section} className="fade space-y-4">
          <View />
        </div>
      </main>
      {message && (
        <div className="pointer-events-none fixed inset-x-4 top-[calc(var(--safe-top)+10px)] z-60 flex justify-center" role="status">
          <p className={`rise max-w-md text-pretty rounded-[22px] px-5 py-3 text-center text-[15px] font-medium shadow-xl shadow-black/40 ${message.ok ? "bg-[#3f6650] text-ivory" : "bg-[#5a3030] text-[#ffdcdc]"}`}>{message.text}</p>
        </div>
      )}
      {menu && <Menu section={section} go={go} onClose={() => setMenu(false)} onLogout={onLogout} />}
      {!viewer && <TabBar items={DOCK} tab={section} onChange={go} />}
    </AdminContext>
  );
}

/** Боковое меню: общие показатели и все разделы. */
function Menu({ section, go, onClose, onLogout }: { section: SectionId; go: (s: SectionId) => void; onClose: () => void; onLogout: () => void }) {
  const { overview } = useAdmin();
  const { taken, free, reserved, total } = overview.counts;
  return (
    <Overlay side="left" label="Меню" onClose={onClose}>
      {(close) => (
        <div className="flex h-full flex-col overflow-y-auto overscroll-contain px-3 pb-4 pt-[calc(var(--safe-top)+16px)]">
          <div className="flex items-start gap-3 px-2">
            <div className="mr-auto">
              <p className="font-display text-[22px] font-medium leading-tight">Рождественский вечер</p>
              <p className="mt-1 text-[13px] text-soft">
                {EVENT_DATE_LABEL}, {EVENT_TIME_LABEL}
              </p>
            </div>
            <button type="button" aria-label="Закрыть меню" onClick={close} className="press flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ivory/10">
              <X size={18} aria-hidden />
            </button>
          </div>
          <div className="mx-1 mt-4 rounded-[20px] bg-black/20 p-3.5">
            <p className="flex items-baseline justify-between text-[13px] text-soft">
              <span>
                <b className="text-[20px] font-bold tabular-nums text-ivory">{taken}</b> из {total} мест занято
              </span>
            </p>
            <span aria-hidden className="mt-2 flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-ivory/12">
              <span className="rounded-full bg-gold" style={{ width: `${(taken / total) * 100}%` }} />
              <span className="rounded-full bg-[#5f9a77]" style={{ width: `${(reserved / total) * 100}%` }} />
            </span>
            <p className="mt-2 text-[12px] tabular-nums text-soft">
              Свободно {free}, в резерве {reserved}
            </p>
          </div>
          <nav aria-label="Все разделы" className="mt-3 space-y-0.5">
            {(overview.role === "VIEWER" ? SECTIONS.slice(0, 1) : SECTIONS).map(({ id, label, icon: Icon }, i) => (
              <button
                key={id}
                type="button"
                aria-current={section === id ? "page" : undefined}
                onClick={() => {
                  haptic("select");
                  go(id);
                  close();
                }}
                className={`flex h-12 w-full items-center gap-3 rounded-2xl px-2.5 text-left text-[16px] font-medium transition-colors active:bg-ivory/10 ${i === DOCK.length ? "mt-3" : ""} ${section === id ? "bg-ivory/12 text-gold-light" : ""}`}
              >
                <IconTile Icon={Icon} tone={section === id ? "gold" : "emerald"} /> {label}
              </button>
            ))}
          </nav>
          {!inTelegram() && (
            <button
              type="button"
              onClick={() => fetch("/api/admin/logout", { method: "POST" }).then(onLogout)}
              className="mt-3 flex h-12 w-full shrink-0 items-center gap-3 rounded-2xl px-2.5 text-left text-[16px] font-medium text-[#f3b4b4] active:bg-ivory/10"
            >
              <IconTile Icon={LogOut} tone="danger" /> Выйти
            </button>
          )}
        </div>
      )}
    </Overlay>
  );
}
