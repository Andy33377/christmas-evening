"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Friend } from "@/components/app/friend";
import { GlassTabBar, type Tab } from "@/components/app/glass-tab-bar";
import { Home } from "@/components/app/home";
import { autoplayMusic } from "@/components/app/music";
import { Seating } from "@/components/app/seating";
import type { Me } from "@/components/app/types";
import { Launch } from "@/components/app/winter";
import { Centered, Notice } from "@/components/ui";
import type { PublicSeatMap } from "@/lib/booking/service";
import { getInitData, getStartParam, getWebApp, haptic, openFullscreen, tmaFetch } from "@/lib/telegram/webapp-client";
import { usePolling } from "@/lib/use-polling";

type Access =
  | { kind: "loading" }
  | { kind: "checking" }
  | { kind: "error"; title: string; text: string }
  | { kind: "ready"; me: Me; notice: string | null };

const INVITE_NOTICE: Record<string, string | null> = {
  linked: null,
  verification: "Ссылка принята. Организатор подтвердит, что это ваш аккаунт.",
  used: "Эта личная ссылка уже использована. Попросите у организатора новую.",
  expired: "Срок личной ссылки истёк. Попросите у организатора новую.",
  invalid: "Личная ссылка не распознана. Попросите у организатора новую.",
  already_linked: "Этот аккаунт уже привязан к другому участнику. Напишите организатору.",
};

/** Сколько видна заставка после загрузки картинки и сколько самое большее ждём саму картинку */
const LAUNCH_MS = 2200;
const PICTURE_WAIT_MS = 5000;

const errorScreen = (title: string, text: string): Access => ({ kind: "error", title, text });

export function MiniApp() {
  const [access, setAccess] = useState<Access>({ kind: "loading" });
  const [launched, setLaunched] = useState(false); // стартовый экран ушёл
  const router = useRouter();

  useEffect(() => {
    const wa = getWebApp();
    wa?.ready();
    wa?.expand();
    wa?.disableVerticalSwipes?.();
    openFullscreen();
    try {
      wa?.setHeaderColor?.("#101713");
      wa?.setBackgroundColor?.("#101713");
      wa?.setBottomBarColor?.("#101713");
    } catch {} // старые версии Telegram

    const start = getStartParam();
    // Ссылка для администраторов: t.me/<бот>/seats?startapp=admin
    if (start === "admin") {
      getInitData(); // сохранить initData до перехода
      router.replace("/admin");
      return;
    }

    (async () => {
      let notice: string | null = null;
      if (start.startsWith("inv_")) {
        const r = await tmaFetch("/api/invite", { method: "POST", body: JSON.stringify({ token: start.slice(4) }) }).catch(() => null);
        if (r?.ok) notice = INVITE_NOTICE[(await r.json()).result] ?? null;
      }
      // При наплыве Telegram может попросить подождать — переспрашиваем сами, человек видит «Проверяем доступ…»
      let res: Response | null = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        res = await tmaFetch("/api/me").catch(() => null);
        if (res && res.status !== 503) break;
        if (attempt === 0) setAccess({ kind: "checking" });
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
      if (!res) return setAccess(errorScreen("Нет соединения", "Проверьте интернет и откройте приложение снова."));
      if (res.ok) {
        const me = (await res.json()) as Me;
        const u = wa?.initDataUnsafe?.user;
        return setAccess({ kind: "ready", notice, me: { ...me, firstName: me.firstName || u?.first_name || "", lastName: me.lastName || u?.last_name || "" } });
      }
      if (res.status === 401) {
        return setAccess(
          errorScreen(
            "Откройте через Telegram",
            getInitData() ? "Сессия устарела. Закройте и откройте приложение снова." : "Приложение работает только внутри Telegram — по кнопке в закрытом канале.",
          ),
        );
      }
      if (res.status === 403) return setAccess(errorScreen("Нет доступа", notice ?? "Приложение доступно только участникам закрытого канала."));
      setAccess(errorScreen("Не удалось проверить доступ", "Telegram временно недоступен. Попробуйте через минуту."));
    })();
  }, [router]);

  // Заставка держится, пока человек не рассмотрел церковь: отсчёт идёт с загрузки картинки
  const [picture, setPicture] = useState(false);
  const [hold, setHold] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setHold(false), picture ? LAUNCH_MS : PICTURE_WAIT_MS);
    return () => clearTimeout(t);
  }, [picture]);
  const leaving = access.kind === "ready" && !hold;
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setLaunched(true), 560); // гаснет за 0,55 с
    return () => clearTimeout(t);
  }, [leaving]);

  if (access.kind === "error") return <Centered title={access.title} text={access.text} />;
  return (
    <>
      {access.kind === "ready" && !hold && <Shell initial={access.me} notice={access.notice} />}
      {/* одно и то же место в дереве: заставка не создаётся заново, снег и наезд не прерываются */}
      {!launched && <Launch status={access.kind === "checking" ? "Сейчас много желающих, ещё пара секунд" : ""} leaving={leaving} onPicture={() => setPicture(true)} />}
    </>
  );
}

function Shell({ initial, notice }: { initial: Me; notice: string | null }) {
  // Кнопка «Занять место» в рассылке ведёт сразу в рассадку: t.me/<бот>/seats?startapp=seats
  const [start] = useState(getStartParam);
  // Кнопка под постом в группе ведёт сразу в «Тайный друг»: t.me/<бот>/seats?startapp=friend
  const [tab, setTab] = useState<Tab>(start === "friend" ? "friend" : start === "seats" ? "seating" : "home");
  const [seatingOpened, setSeatingOpened] = useState(start === "seats");
  const [focusMine, setFocusMine] = useState(0);
  const [immersed, setImmersed] = useState(false); // прогулка или вид с места: меню убирается
  const [friend, setFriend] = useState(initial.friend);
  const [shownNotice, setShownNotice] = useState(notice);

  useEffect(() => autoplayMusic(), []);

  const loadMe = useCallback(async () => {
    const r = await tmaFetch("/api/me");
    if (!r.ok) throw new Error(String(r.status));
    const next = (await r.json()) as Me;
    setFriend(next.friend);
    return next;
  }, []);
  const { data: fresh } = usePolling<Me>(loadMe, 45_000);
  const me: Me = { ...initial, announcements: fresh?.announcements ?? initial.announcements, seating: fresh?.seating ?? initial.seating, preview: fresh?.preview ?? initial.preview, friend };

  const seats = usePolling<PublicSeatMap>(
    async () => {
      const r = await tmaFetch("/api/seats");
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    },
    tab === "seating" ? 4000 : 20_000,
    me.seating && tab !== "friend",
  );

  const go = (next: Tab) => {
    if (next === "seating") setSeatingOpened(true);
    setTab(next);
    window.scrollTo(0, 0);
  };

  return (
    <>
      <main>
        {tab === "home" && (
          <Home
            me={me}
            seats={seats.data}
            onOpen={go}
            onShowSeat={() => {
              setFocusMine((n) => n + 1);
              go("seating");
            }}
          />
        )}
        {/* Зал остаётся в памяти, чтобы не строить 3D заново; невидимый он не рисуется */}
        {seatingOpened && (
          <div hidden={tab !== "seating"}>
            <Seating me={me} data={seats.data} offline={seats.offline} refresh={seats.refresh} active={tab === "seating"} focusMine={focusMine} onImmersed={setImmersed} />
          </div>
        )}
        {tab === "friend" && <Friend friend={friend} onChange={setFriend} />}
      </main>
      {shownNotice && (
        <div className="fixed inset-x-4 top-[calc(var(--safe-top)+8px)] z-40 mx-auto max-w-md">
          <button
            type="button"
            className="w-full"
            onClick={() => {
              haptic("tap");
              setShownNotice(null);
            }}
          >
            <Notice tone="info">{shownNotice}</Notice>
          </button>
        </div>
      )}
      <GlassTabBar tab={tab} onChange={go} dot={friend.status === "ready" ? "friend" : null} live={tab === "seating"} hidden={immersed} />
    </>
  );
}
