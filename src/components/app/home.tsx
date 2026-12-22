import { useEffect, useState } from "react";
import Image from "next/image";
import { Armchair, ChevronRight, Gift, MapPin, type LucideIcon } from "lucide-react";
import type { PublicSeatMap } from "@/lib/booking/service";
import { EVENT_DATE_LABEL, EVENT_START, EVENT_TIME_LABEL, plural } from "@/lib/time";
import { haptic } from "@/lib/telegram/webapp-client";
import type { Tab } from "./glass-tab-bar";
import type { Me } from "./types";

const MAP_URL = "https://maps.app.goo.gl/gN1rXZqWVoKm4YvK8";

export function Home({ me, seats, onOpen, onShowSeat }: { me: Me; seats: PublicSeatMap | null; onOpen: (t: Tab) => void; onShowSeat: () => void }) {
  const booking = seats?.myBooking;
  return (
    <div className="mx-auto max-w-xl px-4 pb-[calc(var(--tabbar)+24px)] pt-[calc(var(--safe-top)+12px)]">
      <section className="rise relative overflow-hidden rounded-[28px] bg-surface">
        <Image src="/hall.webp" alt="Зал рождественского вечера, 3D-модель" width={1080} height={1080} priority unoptimized className="aspect-[5/6] w-full origin-bottom scale-[1.13] object-cover sm:aspect-[4/3]" />
        <div className="absolute inset-0 bg-linear-to-t from-night via-night/55 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-5">
          <p className="text-[13px] text-gold">Церковь «Спасение», Бендеры</p>
          <h1 className="mt-1 font-display text-[30px] font-medium leading-[1.12] tracking-[-0.01em]">Рождественский вечер</h1>
          <p className="mt-1.5 text-[15px] text-ivory/80">
            {EVENT_DATE_LABEL}, {EVENT_TIME_LABEL}
          </p>
          <Countdown />
        </div>
      </section>

      {booking && (
        <Ticket name={`${booking.firstName} ${booking.lastName}`} table={booking.tableNumber} seat={booking.seatNumber} onShow={onShowSeat} />
      )}

      <div className="mt-3 divide-y divide-line overflow-hidden rounded-3xl bg-surface">
        {!booking && <Row Icon={Armchair} title="Рассадка" {...seatingText(me, seats)} onClick={() => onOpen("seating")} />}
        <Row Icon={Gift} title="Тайный друг" {...friendText(me)} onClick={() => onOpen("friend")} />
        <Row Icon={MapPin} title="Как добраться" text={"Бендеры, ул.\u00a0Клары\u00a0Цеткин,\u00a02"} href={MAP_URL} />
      </div>

      {me.announcements.length > 0 && (
        <section className="mt-7">
          <h2 className="px-1 font-display text-[19px] font-medium">Объявления</h2>
          <ul className="mt-2.5 space-y-2.5">
            {me.announcements.map((a) => (
              <li key={a.id} className="rounded-3xl bg-surface px-5 py-4">
                <h3 className="text-[16px] font-medium">{a.title}</h3>
                <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed text-soft">{a.body}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function seatingText(me: Me, seats: PublicSeatMap | null): { text: string; accent?: boolean } {
  if (!me.seating) return { text: "Доступна участникам закрытого канала" };
  if (!seats) return { text: "Загружаем…" };
  if (me.preview || seats.state === "WAITING") return { text: "Скоро откроется. Зал уже можно осмотреть" };
  if (seats.state === "CLOSED") return { text: "Выбор мест завершён" };
  return { text: `Выберите место, свободно\u00a0${seats.counts.free}`, accent: true };
}

function friendText(me: Me): { text: string; accent?: boolean } {
  switch (me.friend.status) {
    case "ready":
      return { text: "Откройте подарок с именем", accent: true };
    case "opened":
      return { text: "Вы знаете, кому готовите подарок" };
    case "waiting":
      return { text: "Вы участвуете. Ждём жеребьёвку" };
    case "verification":
      return { text: "Организатор проверяет вашу привязку" };
    case "registration_pending":
      return { text: "Регистрация ожидает подтверждения" };
    default:
      return { text: "Вы не участвуете в игре" };
  }
}

function Row({ Icon, title, text, accent, onClick, href }: { Icon: LucideIcon; title: string; text: string; accent?: boolean; onClick?: () => void; href?: string }) {
  const className = "flex w-full items-center gap-4 px-4 py-4 text-left transition-colors active:bg-raised";
  const click = () => {
    haptic("tap");
    onClick?.();
  };
  const inner = (
    <>
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${accent ? "bg-gold text-night" : "bg-emerald/55 text-gold-light"}`}>
        <Icon size={21} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-medium">{title}</span>
        <span className={`block text-[14px] leading-snug ${accent ? "text-gold-light" : "text-soft"}`}>{text}</span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-muted" aria-hidden />
    </>
  );
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={click} className={className}>
      {inner}
    </a>
  ) : (
    <button type="button" onClick={click} className={className}>
      {inner}
    </button>
  );
}

function Countdown() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(t);
  }, []);
  const minutes = Math.floor((EVENT_START.getTime() - now) / 60_000);
  if (minutes < 0) return minutes > -300 ? <p className="mt-3 text-[15px] font-medium text-gold-light">Вечер идёт прямо сейчас</p> : null;
  const [d, h, m] = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24, minutes % 60];
  const parts: [number, string][] = [
    [d, plural(d, ["день", "дня", "дней"])],
    [h, plural(h, ["час", "часа", "часов"])],
    [m, plural(m, ["минута", "минуты", "минут"])],
  ];
  return (
    <p className="mt-4 flex gap-5" aria-label="До начала вечера">
      {parts.map(([n, label]) => (
        <span key={label}>
          <span className="font-display text-[26px] font-medium tabular-nums text-gold-light">{n}</span> <span className="text-[13px] text-ivory/70">{label}</span>
        </span>
      ))}
    </p>
  );
}

function Ticket({ name, table, seat, onShow }: { name: string; table: number; seat: number; onShow: () => void }) {
  const notch = "absolute top-1/2 h-5 w-5 -translate-y-1/2 rounded-full bg-night";
  return (
    <section className="rise mt-3 rounded-3xl bg-linear-to-br from-[#e6d2ab] to-[#cbb07f] text-night [animation-delay:60ms]" aria-label="Ваш билет">
      <div className="px-5 pb-4 pt-5">
        <p className="text-[13px] text-night/70">Ваш билет</p>
        <p className="mt-0.5 font-display text-[22px] font-semibold leading-tight">{name}</p>
        <dl className="mt-4 grid grid-cols-3 gap-3">
          <Cell label="Стол" value={table} />
          <Cell label="Место" value={seat} />
          <Cell label={EVENT_DATE_LABEL} value={EVENT_TIME_LABEL} />
        </dl>
      </div>
      <div className="relative">
        <span className={`${notch} -left-2.5`} />
        <span className={`${notch} -right-2.5`} />
        <div className="mx-5 border-t border-dashed border-night/30" />
      </div>
      <button
        type="button"
        onClick={() => {
          haptic("tap");
          onShow();
        }}
        className="flex w-full items-center justify-between px-5 py-4 text-[15px] font-semibold active:opacity-70"
      >
        Показать моё место <ChevronRight size={18} aria-hidden />
      </button>
    </section>
  );
}

const Cell = ({ label, value }: { label: string; value: string | number }) => (
  <div>
    <dt className="text-[13px] text-night/70">{label}</dt>
    <dd className="font-display text-[25px] font-semibold tabular-nums leading-tight">{value}</dd>
  </div>
);
