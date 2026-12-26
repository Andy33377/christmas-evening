import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Eye, ListChecks, MessageCircle, RotateCcw, Users, X } from "lucide-react";
import { Rewards } from "@/components/game/rewards";
import { PeopleWindow, type Present } from "@/components/game/people-window";
import { PlayerWindow } from "@/components/game/player-card";
import type { Tab } from "@/components/game/panel";
import { useGame } from "@/components/game/use-game";
import { Legend, SeatMap, type SeatVisual } from "@/components/seat-map";
import { GlassButton, Notice, PrimaryButton, SecondaryButton, StateBadge } from "@/components/ui";
import type { PublicSeatMap } from "@/lib/booking/service";
import { seatFigures } from "@/lib/figure";
import { SEATS } from "@/lib/hall-layout";
import { confirmAction, haptic, openProfile, tmaFetch } from "@/lib/telegram/webapp-client";
import { formatEventTime, openingLabel } from "@/lib/time";
import { VENUE } from "@/lib/venue";
import type { Deed } from "@/lib/game/rules";
import { NPCS, type Look } from "@/lib/game/npc";
import { heroesFor, type Hero } from "@/lib/heroes";
import { useMusic } from "./music";
import type { Me } from "./types";
import { WalkButton } from "./walk-button";
import { WalkMenu } from "./walk-menu";

// Three.js не попадает в основной бандл: грузится, только когда открыта рассадка
const Hall3D = dynamic(() => import("@/components/hall-3d"), { ssr: false, loading: () => <MapLoading /> });

const GamePanel = dynamic(() => import("@/components/game/panel"), { ssr: false });

const BOOK_ERRORS: Record<string, string> = {
  taken: "Это место уже занято. Пожалуйста, выберите другое.",
  reserved: "Это место зарезервировано. Пожалуйста, выберите другое.",
  already_booked: "У вас уже есть забронированное место.",
  name_taken: "На это имя и фамилию место уже занято: на человека одно место. Если вы тёзка, напишите организатору.",
  not_open: "Бронирование сейчас недоступно.",
  not_found: "Бронь уже отменена.",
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

/** Пока человек в общем зале, раз в минуту говорим об этом сайту: организатор видит в админке, кто сейчас гуляет */
const PRESENT_MS = 60_000;
function usePresence(here: boolean) {
  useEffect(() => {
    if (!here) return;
    const tell = (on: boolean) => void tmaFetch("/api/online", { method: "POST", body: JSON.stringify({ here: on }), keepalive: true }).catch(() => {});
    tell(true);
    const timer = setInterval(() => tell(true), PRESENT_MS);
    return () => {
      clearInterval(timer);
      tell(false);
    };
  }, [here]);
}

type Props = { me: Me; data: PublicSeatMap | null; offline: boolean; refresh: () => void; active: boolean; focusMine: number; onImmersed: (on: boolean) => void };

export function Seating({ me, data, offline, refresh, active, focusMine, onImmersed }: Props) {
  const [{ mode, forced }, setMode] = useState(initialMode);
  const [fallback, setFallback] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [walking, setWalking] = useState(false);
  /** меню входа: пока человек выбирает персонажа и ник, зал под ним готовится */
  const [menu, setMenu] = useState(false);
  const [panel, setPanel] = useState<Tab | null>(null);
  const game = useGame(me.seating, menu && !walking);
  /** выбранный в меню персонаж; пока человек не выбирал сам — тот, кем он ходил в прошлый раз */
  const [chosen, setChosen] = useState<Hero | null>(null);
  const saved = heroesFor(!!me.gold).find((h) => h === game.player?.hero);
  /** персонаж, которого человеку выдал организатор: он ходит в его облике, а свой выбор остаётся на потом */
  const npc = game.state?.npc ?? null;
  const hero = chosen ?? saved ?? (npc && NPCS[npc].base);
  const look = npc ?? hero;
  const [prepared, setPrepared] = useState<Look | null>(null);
  const [raceKey, setRaceKey] = useState(0);
  const [ownEyes, setOwnEyes] = useState(true);
  const [rushKey, setRushKey] = useState(0);
  const [errand, setErrand] = useState<{ id: Deed; key: number } | null>(null);
  /** кто ещё в зале; null — связи с другими нет */
  const [company, setCompany] = useState<Present[] | null>(null);
  const [people, setPeople] = useState(false);
  const [card, setCard] = useState<string | null>(null);
  const here = walking && company !== null;
  usePresence(here);
  const music = useMusic();
  const [resetKey, setResetKey] = useState(0);
  const [released, setReleased] = useState<string | null>(null); // место, от которого человек только что отказался
  const [asked, setAsked] = useState<string | null>(null); // занятое место, на которое нажали: кто там сидит
  // Место, для которого открыта анкета. Имя человек пишет сам: в Telegram часто стоит прозвище, а его увидят гости и организатор
  const [filling, setFilling] = useState<string | null>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const frame = useRef<HTMLDivElement>(null);
  const immersed = walking || menu || !!viewing;
  useEffect(() => onImmersed(immersed), [immersed, onImmersed]);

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
  const figures = useMemo(() => seatFigures(data?.seats ?? []), [data]);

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
  const neighbour = data.seats.find((s) => s.id === asked && ((s.status === "taken" && s.name) || (s.status === "reserved" && s.reservedFor)));
  const shownError = error ?? (lostSeat ? BOOK_ERRORS.taken : null);

  const leave = () => {
    setWalking(false);
    setMenu(false);
    setPanel(null);
    setPeople(false);
    setCard(null);
    setPrepared(null);
    setChosen(null);
    setErrand(null);
  };
  const switchMode = (next: Mode) => {
    haptic("select");
    setFallback(null);
    setViewing(null);
    leave();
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
    setAsked(id);
    if (s?.status === "taken" && !s.name) setInfo(`${where} — уже зарезервировано`);
    if (s?.status === "reserved" && !s.reservedFor) setInfo(`${where} — резерв организатора`);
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
        setFilling(null);
        setReleased(null);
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

  const cancel = async () => {
    if (submitting || !(await confirmAction("Отказаться от места? Оно сразу освободится, и его сможет занять другой человек."))) return;
    setSubmitting(true);
    setError(null);
    setInfo(null);
    try {
      const r = await tmaFetch("/api/bookings", { method: "DELETE" });
      if (r.ok) {
        haptic("success");
        setInfo("Вы отказались от места. Выберите другое.");
        setReleased(booking?.seatId ?? null);
        if (booking) {
          setFirstName(booking.firstName);
          setLastName(booking.lastName);
        }
        setResetKey((k) => k + 1); // снова весь зал
      } else setError(BOOK_ERRORS[(await r.json().catch(() => ({}))).error] ?? "Не получилось отменить. Попробуйте ещё раз.");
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
    <div className="group relative flex h-dvh flex-col overflow-hidden">
      {/* Зал лежит под меню во весь экран и не меняет размер: панели открываются, а картинка не прыгает */}
      {mode === "3d" && (
        <Hall3D
          frame={frame}
          statuses={statuses}
          figures={figures}
          onSeatTap={onSeatTap}
          focusSeatId={focusMine ? booking?.seatId : null}
          key={focusMine}
          viewSeatId={viewing}
          lobby={menu && !walking}
          onPrepared={setPrepared}
          walking={walking}
          hero={look}
          nick={game.player ? `${npc ?? ""} ${game.player.nick}` : undefined}
          game={game}
          raceKey={raceKey}
          rushKey={rushKey}
          errand={errand}
          ownEyes={ownEyes}
          onCompany={setCompany}
          resetKey={resetKey}
          active={active && !(walking && (menu || panel))}
          forced={forced}
          intro
          onFail={(reason) => {
            setViewing(null);
            leave();
            setMode({ mode: "2d", forced: false });
            setFallback(reason === "slow" ? "Включили 2D-схему: на этом устройстве 3D работает медленно." : "3D недоступно на этом устройстве. Показываем 2D-схему.");
          }}
        />
      )}
      <header
        inert={immersed}
        className={`pointer-events-none z-10 flex items-center justify-between gap-3 px-4 pb-6 pt-[calc(var(--safe-top)+10px)] transition-[translate,opacity] duration-500 ease-ios ${mode === "3d" ? "bg-linear-to-b from-night from-55% to-transparent" : ""} ${immersed ? "-translate-y-full opacity-0" : ""}`}
      >
        <div className="min-w-0">
          <h1 className="flex items-center gap-2.5 font-display text-[22px] font-medium tracking-[-0.01em]">
            Рассадка <StateBadge state={data.state} />
          </h1>
          <p className="mt-0.5 text-[13px] tabular-nums text-soft">
            Свободно {data.counts.free} · Занято {data.counts.taken + data.counts.reserved}
          </p>
        </div>
        <div role="group" aria-label="Режим схемы" className="pointer-events-auto relative flex rounded-full bg-surface p-1">
          <span
            aria-hidden
            className={`absolute inset-y-1 left-1 w-12 rounded-full bg-ivory/14 shadow-[inset_0_0.5px_0_rgb(255_255_255/0.25)] transition-transform duration-500 ease-ios ${mode === "2d" ? "translate-x-full" : ""}`}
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

      <div ref={frame} className={`relative min-h-0 flex-1 ${mode === "3d" ? "pointer-events-none z-10" : "-mt-4"}`}>
        {mode === "3d" ? (
          <>
            {viewing ? (
              <div className="fade fixed inset-x-0 bottom-[calc(var(--safe-bottom)+16px)] flex flex-col items-center gap-2">
                {!VENUE.confirmed && <p className="rounded-full bg-night/70 px-3 py-1 text-[12px] text-ivory/80">Ориентировочный вид. Проведите, чтобы осмотреться</p>}
                <GlassButton className="pointer-events-auto" onClick={() => setViewing(null)}>
                  <X size={17} aria-hidden /> Вернуться к залу
                </GlassButton>
              </div>
            ) : walking ? (
              <div className="fade fixed left-[calc(var(--safe-left)+16px)] right-[calc(var(--safe-right)+16px)] top-[calc(var(--safe-top)+10px)] flex items-center gap-2 group-has-data-window:invisible">
                <GlassButton aria-label={`Задания. Уровень ${game.level}`} className="pointer-events-auto gap-1.5! px-3! max-[359px]:w-11 max-[359px]:px-0!" onClick={() => setPanel("tasks")}>
                  <ListChecks size={18} aria-hidden /> <span className="tabular-nums max-[359px]:hidden">{game.level}</span>
                </GlassButton>
                <GlassButton aria-label="Смотреть своими глазами" aria-pressed={ownEyes} className={`pointer-events-auto w-11 px-0! ${ownEyes ? "bg-ivory/20!" : ""}`} onClick={() => setOwnEyes(!ownEyes)}>
                  <Eye size={18} aria-hidden />
                </GlassButton>
                <GlassButton data-music aria-label={music.label} className="pointer-events-auto w-11 px-0!" onClick={music.toggle}>
                  <music.Icon size={18} aria-hidden />
                </GlassButton>
                {company && (
                  <GlassButton aria-label={`Людей в зале: ${company.length + 1}`} aria-haspopup="dialog" className="fade pointer-events-auto ml-auto gap-1.5! px-3! tabular-nums" onClick={() => setPeople(true)}>
                    <Users size={16} aria-hidden /> {company.length + 1}
                  </GlassButton>
                )}
                <GlassButton aria-label="Выйти" className={`pointer-events-auto ${company ? "" : "ml-auto"}`} onClick={leave}>
                  <X size={17} aria-hidden /> <span className="max-[359px]:hidden">Выйти</span>
                </GlassButton>
              </div>
            ) : (
              <>
              <WalkButton
                className="pointer-events-auto absolute bottom-3 left-4 group-has-data-[phase=intro]:invisible group-has-data-[phase=loading]:invisible"
                onClick={() => {
                  haptic("tap");
                  setMenu(true);
                }}
              />
              <GlassButton aria-label="Весь зал" className="pointer-events-auto absolute bottom-3 right-4 w-11 px-0! group-has-data-[phase=intro]:invisible group-has-data-[phase=loading]:invisible" onClick={() => setResetKey((k) => k + 1)}>
                <RotateCcw size={18} aria-hidden />
              </GlassButton>
              </>
            )}
          </>
        ) : (
          <div className="h-full px-3">
            <SeatMap key={resetKey} statuses={statuses} onSeatTap={onSeatTap} focusSeatId={booking?.seatId === released ? null : booking?.seatId} />
          </div>
        )}
      </div>

      {menu && (
        <WalkMenu
          game={game}
          gold={!!me.gold}
          hero={hero}
          onHero={setChosen}
          npc={npc}
          ready={look !== null && prepared === look}
          changing={walking}
          onOpen={setPanel}
          onClose={() => (walking ? setMenu(false) : leave())}
          onEnter={() => {
            setMenu(false);
            setWalking(true);
          }}
        />
      )}
      {panel && (
        <GamePanel
          game={game}
          tab={panel}
          onTab={setPanel}
          onClose={() => setPanel(null)}
          onErrand={
            walking
              ? (id) => {
                  setPanel(null);
                  setErrand({ id, key: (errand?.key ?? 0) + 1 });
                }
              : undefined
          }
          onRace={
            walking
              ? () => {
                  setPanel(null);
                  setRaceKey(raceKey + 1);
                }
              : undefined
          }
          onTeam={
            here && company.length
              ? () => {
                  setPanel(null);
                  setRushKey(rushKey + 1);
                }
              : undefined
          }
          onChange={
            walking
              ? () => {
                  setPanel(null);
                  setMenu(true);
                }
              : undefined
          }
        />
      )}
      {here && people && !card && <PeopleWindow people={company} me={game.player && look && { nick: game.player.nick, hero: look }} onPick={setCard} onClose={() => setPeople(false)} />}
      {here && card && <PlayerWindow nick={card} onClose={() => setCard(null)} />}
      <Rewards news={game.news} />

      {!immersed && (
        <div className={`z-10 w-full px-4 pb-[calc(var(--tabbar)+8px)] ${mode === "3d" ? "bg-linear-to-t from-night from-86% to-transparent pt-5" : "pt-2"}`}>
        <div className="mx-auto max-w-xl space-y-2">
          <Legend hall={mode === "3d"} />
          {offline && <Notice tone="warn">Нет соединения — статусы мест могут быть неактуальны</Notice>}
          {fallback && <Notice tone="warn">{fallback}</Notice>}
          {shownError && <Notice tone="error">{shownError}</Notice>}
          {info && !shownError && <Notice tone="info">{info}</Notice>}

          {neighbour ? (
            <NeighbourCard seat={neighbour} mine={booking} onClose={() => setAsked(null)} />
          ) : booking ? (
            <section className="rounded-3xl bg-surface px-5 py-3.5">
              <div className="flex items-center justify-between gap-3">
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
              </div>
              {data.names && !booking.username && <p className="mt-2 text-[13px] leading-snug text-gold-light">У вас нет ника в Telegram, поэтому гости не смогут вам написать. Его можно добавить в настройках Telegram.</p>}
              {data.state === "OPEN" && (
                <button type="button" onClick={cancel} disabled={submitting} className="press mt-2 h-10 text-[14px] font-medium text-[#f3b4b4] disabled:opacity-40">
                  Отказаться и выбрать другое место
                </button>
              )}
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
              {!canBook && <p className="text-[14px] leading-snug text-soft">{me.preview || data.state === "WAITING" ? data.opensAt && !me.preview ? `Занять место можно будет: ${openingLabel(data.opensAt)}.` : "Занять место можно будет, когда организатор откроет рассадку." : "Бронирование закрыто."}</p>}
              {canBook && filling !== seat.id && (
                <>
                  <PrimaryButton
                    onClick={() => {
                      haptic("tap");
                      setFilling(seat.id);
                    }}
                  >
                    Зарезервировать
                  </PrimaryButton>
                  <p className="text-center text-[12px] text-soft">Одно место на одно имя и фамилию. От него можно отказаться и выбрать другое</p>
                </>
              )}
              {canBook && filling === seat.id && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <Input label="Имя" value={firstName} onChange={setFirstName} autoComplete="given-name" />
                    <Input label="Фамилия" value={lastName} onChange={setLastName} autoComplete="family-name" />
                  </div>
                  <PrimaryButton type="submit" disabled={submitting || !firstName.trim() || !lastName.trim()}>
                    {submitting ? "Резервируем…" : "Подтвердить"}
                  </PrimaryButton>
                  <p className="text-center text-[12px] text-soft">{data.names ? "Имя и ссылку на ваш Telegram увидят другие гости" : "Напишите настоящие имя и фамилию"}</p>
                </>
              )}
            </form>
          ) : (
            <Notice>
              {me.preview
                ? "Предварительный просмотр зала. Бронирование откроется позже."
                : data.state === "WAITING"
                  ? data.opensAt ? `Бронирование откроется: ${openingLabel(data.opensAt)}. Зал уже можно осмотреть.` : "Бронирование ещё не открыто. Зал можно осмотреть."
                  : data.state === "CLOSED"
                    ? "Бронирование закрыто."
                    : "Нажмите на стол, затем выберите свободный стул."}
            </Notice>
          )}
        </div>
        </div>
      )}
    </div>
  );
}

/** Кто занял место и кнопка «Написать»: гости сами договариваются, если хотят поменяться */
function NeighbourCard({ seat, mine, onClose }: { seat: PublicSeatMap["seats"][number]; mine: PublicSeatMap["myBooking"]; onClose: () => void }) {
  const { tableNumber, seatNumber } = SEATS.find((s) => s.id === seat.id)!;
  const draft = `Здравствуйте! Вы заняли на Рождественском вечере стол ${tableNumber}, место ${seatNumber}. ${mine ? `У меня стол ${mine.tableNumber}, место ${mine.seatNumber}. ` : ""}Можем договориться о смене места?`;
  return (
    <section aria-label="Кто занял место" className="rise rounded-3xl bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] text-soft">
            Стол {tableNumber} · Место {seatNumber} · зарезервировано
          </p>
          <p className="text-[18px] font-semibold wrap-anywhere">{seat.reservedFor ?? seat.name}</p>
          {seat.username && <p className="truncate text-[13px] text-soft">@{seat.username}</p>}
        </div>
        <button type="button" aria-label="Закрыть" onClick={onClose} className="press -mr-1 -mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ivory/10 text-soft">
          <X size={18} aria-hidden />
        </button>
      </div>
      {seat.reservedFor ? (
        <p className="mt-2 text-[14px] leading-snug text-soft">Это место занял организатор. Выберите другое.</p>
      ) : seat.username ? (
        <SecondaryButton
          className="mt-3 w-full"
          onClick={() => {
            haptic("tap");
            openProfile(seat.username!, draft);
          }}
        >
          <MessageCircle size={18} aria-hidden /> Написать в Telegram
        </SecondaryButton>
      ) : (
        <p className="mt-2 text-[14px] leading-snug text-soft">У этого гостя нет ника в Telegram, поэтому написать отсюда нельзя. Спросите организатора.</p>
      )}
    </section>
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
