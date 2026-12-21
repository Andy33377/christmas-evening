"use client";

import { useCallback, useEffect, useState } from "react";
import { Armchair, Download, Gift, LayoutGrid, LogOut, Megaphone, MessageCircle, Settings, Users } from "lucide-react";
import QRCode from "qrcode";
import { Centered, Notice, StateBadge } from "@/components/ui";
import { usePolling } from "@/lib/use-polling";
import { getWebApp } from "@/lib/telegram/webapp-client";
import { api, inTelegram, Unauthorized } from "./api";
import { AdminContext, Loading, type Overview, type SectionId } from "./kit";
import { AnnouncementsSection } from "./sections/announcements";
import { CommsSection } from "./sections/comms";
import { ExportSection } from "./sections/export";
import { FriendSection } from "./sections/friend";
import { GuestsSection } from "./sections/guests";
import { OverviewSection } from "./sections/overview";
import { SeatingSection } from "./sections/seating";
import { SettingsSection } from "./sections/settings";

const SECTIONS: { id: SectionId; label: string; icon: typeof Users; view: () => React.ReactNode }[] = [
  { id: "overview", label: "Обзор", icon: LayoutGrid, view: OverviewSection },
  { id: "guests", label: "Участники", icon: Users, view: GuestsSection },
  { id: "seating", label: "Рассадка", icon: Armchair, view: SeatingSection },
  { id: "friend", label: "Тайный друг", icon: Gift, view: FriendSection },
  { id: "comms", label: "Коммуникация", icon: MessageCircle, view: CommsSection },
  { id: "announcements", label: "Объявления", icon: Megaphone, view: AnnouncementsSection },
  { id: "export", label: "Экспорт", icon: Download, view: ExportSection },
  { id: "settings", label: "Настройки", icon: Settings, view: SettingsSection },
];

export function AdminApp() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const logout = useCallback(() => setAuthed(false), []);
  const login = useCallback(() => setAuthed(true), []);

  useEffect(() => {
    const wa = getWebApp();
    wa?.ready();
    wa?.expand();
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
  const load = useCallback(
    () =>
      api<Overview>("overview").catch((e) => {
        if (e instanceof Unauthorized) onLogout();
        throw e;
      }),
    [onLogout],
  );
  const { data, offline, refresh } = usePolling(load, 5000);

  if (!data) return <Loading offline={offline} />;

  const run = async (fn: () => Promise<unknown>, ok: string | ((r: never) => string)) => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await fn();
      const text = typeof ok === "string" ? ok : ok(r as never);
      if (text) setMessage({ ok: true, text });
      return true;
    } catch (e) {
      if (e instanceof Unauthorized) onLogout();
      else setMessage({ ok: false, text: e instanceof TypeError ? "Нет соединения. Проверьте интернет и повторите." : (e as Error).message });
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
  const View = SECTIONS.find((s) => s.id === section)!.view;

  return (
    <AdminContext value={{ overview: data, run, busy, go, logout: onLogout, refresh }}>
      <div className="mx-auto max-w-7xl lg:grid lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-6 lg:px-6">
        <header className="sticky top-0 z-20 bg-night pt-(--safe-top) lg:h-dvh lg:py-6">
          <div className="flex items-center gap-3 px-4 py-3 lg:px-3 lg:pb-5">
            <h1 className="text-[17px] font-semibold tracking-tight">Управление вечером</h1>
            <span className="lg:hidden">
              <StateBadge state={data.state} />
            </span>
          </div>
          <nav aria-label="Разделы" className="flex gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none] lg:flex-col lg:px-0">
            {SECTIONS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                aria-current={section === id ? "page" : undefined}
                onClick={(e) => {
                  e.currentTarget.scrollIntoView({ inline: "center", block: "nearest" });
                  go(id);
                }}
                className={`flex h-10 shrink-0 items-center gap-2.5 rounded-xl px-3 text-[14px] font-medium ${section === id ? "bg-raised text-gold-light" : "text-soft hover:text-ivory"}`}
              >
                <Icon size={18} aria-hidden /> {label}
              </button>
            ))}
            {!inTelegram() && (
              <button
                type="button"
                onClick={() => fetch("/api/admin/logout", { method: "POST" }).then(onLogout)}
                className="flex h-10 shrink-0 items-center gap-2.5 rounded-xl px-3 text-[14px] text-soft hover:text-ivory lg:mt-4"
              >
                <LogOut size={18} aria-hidden /> Выйти
              </button>
            )}
          </nav>
        </header>
        <main className="min-w-0 space-y-4 px-4 pb-[calc(var(--safe-bottom)+24px)] pt-2 lg:px-0 lg:pt-6">
          {offline && <Notice tone="warn">Нет соединения — данные могут быть неактуальны</Notice>}
          {message && (
            <div className="sticky top-28 z-10 lg:top-4" role="status">
              <p className={`fade rounded-2xl px-4 py-3 text-[14px] shadow-lg shadow-black/30 ${message.ok ? "bg-emerald text-ivory" : "bg-[#4a2a2a] text-[#ffd0d0]"}`}>{message.text}</p>
            </div>
          )}
          <View key={section} />
        </main>
      </div>
    </AdminContext>
  );
}
