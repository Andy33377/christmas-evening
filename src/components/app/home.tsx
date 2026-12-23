import { useEffect, useState } from "react";
import Image from "next/image";
import { ChevronRight, Navigation } from "lucide-react";
import type { PublicSeatMap } from "@/lib/booking/service";
import { EVENT_CHECKIN_LABEL, EVENT_DATE_LABEL, EVENT_START, EVENT_TIME_LABEL, openingLabel, plural } from "@/lib/time";
import { haptic } from "@/lib/telegram/webapp-client";
import type { Tab } from "./glass-tab-bar";
import { useMusic } from "./music";
import type { Me } from "./types";
import { Snowfall } from "./winter";

const MAP_URL = "https://maps.app.goo.gl/gN1rXZqWVoKm4YvK8";

/** Приглашение: небо со звездой и названием, под ним церковь; дальше — зал, подарок и объявления. */
export function Home({ me, seats, onOpen, onShowSeat }: { me: Me; seats: PublicSeatMap | null; onOpen: (t: Tab) => void; onShowSeat: () => void }) {
  const booking = seats?.myBooking;
  const music = useMusic();
  const open = (tab: Tab) => () => {
    haptic("tap");
    onOpen(tab);
  };
  return (
    // --w — ширина колонки: кадр, заголовок и отступы держат пропорции на любом телефоне
    <div className="relative mx-auto flow-root max-w-xl pb-[calc(var(--tabbar)+28px)] [--w:min(100vw,36rem)]">
      {/* кадр стоит от кнопок Telegram, а не от края экрана: звезда всегда под названием. Небо над ним — отражение того же кадра */}
      <div className="absolute inset-x-0 top-0 h-[calc(var(--safe-top)+var(--w)*1.75)] overflow-hidden [mask-image:linear-gradient(#000_76%,transparent)] sm:[mask-composite:intersect] sm:[mask-image:linear-gradient(#000_76%,transparent),linear-gradient(90deg,transparent,#000_18%,#000_82%,transparent)]">
        <Image src="/winter.webp" alt="" width={1620} height={2008} priority unoptimized className="absolute bottom-[calc(var(--w)*1.75-1px)] h-[calc(var(--w)*1.75)] w-full -scale-y-100 object-cover object-[38%_0]" />
        <Image src="/winter.webp" alt="Церковь «Спасение» зимним вечером" width={1620} height={2008} priority unoptimized className="absolute bottom-0 h-[calc(var(--w)*1.75)] w-full object-cover object-[38%_0]" />
        <Snowfall fade className="absolute inset-0 h-full w-full" />
      </div>

      <header className="rise relative flex h-[calc(var(--safe-top)+var(--w)*1.27)] flex-col text-center">
        <h1 className="mt-[calc(var(--safe-top)+var(--w)*0.03)] font-display text-[calc(var(--w)*0.108)] font-medium leading-[1.02] tracking-[-0.02em]">
          Рождественский
          <br />
          вечер
        </h1>
      </header>

      <section className="rise relative px-5 text-center" aria-label="Когда и где">
        <p className="text-[20px] font-medium">
          Суббота, {EVENT_DATE_LABEL}, {EVENT_TIME_LABEL}
        </p>
        <p className="mt-1 text-[16px] text-ivory/80">Регистрация гостей с {EVENT_CHECKIN_LABEL}</p>
        <Countdown />
        <div className="mt-4 flex justify-center gap-2">
          <a href={MAP_URL} target="_blank" rel="noopener noreferrer" onClick={() => haptic("tap")} className="press inline-flex h-11 items-center gap-2 rounded-xl bg-ivory px-5 text-[15px] font-medium text-night">
            <Navigation size={16} strokeWidth={1.5} aria-hidden /> Как добраться
          </a>
          <button type="button" data-music aria-label={music.label} onClick={music.toggle} className="press inline-flex h-11 items-center gap-2 rounded-xl bg-raised px-4 text-[15px] font-medium text-ivory">
            <music.Icon size={16} strokeWidth={1.5} aria-hidden /> Музыка
          </button>
        </div>
        <p className="mt-3 text-[14px] text-soft">{"Церковь «Спасение», Бендеры, ул.\u00a0Клары\u00a0Цеткин,\u00a02"}</p>
      </section>

      <div className="relative mt-10 space-y-8 px-5">
        {booking ? (
          <Ticket name={`${booking.firstName} ${booking.lastName}`} table={booking.tableNumber} seat={booking.seatNumber} onShow={onShowSeat} />
        ) : (
          <HallCard {...seatingText(me, seats)} onClick={open("seating")} />
        )}
        <GiftTag {...friendText(me)} onClick={open("friend")} />
      </div>

      {me.announcements.length > 0 && (
        <section className="relative mt-10 px-5">
          <h2 className="font-display text-[24px] font-medium">Объявления</h2>
          <ul className="divide-y divide-line">
            {me.announcements.map((a) => (
              <li key={a.id} className="py-4">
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

/** Настоящий вид зала из приложения, а не значок */
function HallCard({ text, accent, onClick }: { text: string; accent?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press block w-full text-left">
      <Image src="/hall-view.webp" alt="" width={1080} height={810} unoptimized className="aspect-4/3 w-full rounded-2xl object-cover" />
      <span className="mt-4 flex items-center gap-4">
        <span className="min-w-0 flex-1">
          <span className="block font-display text-[24px] font-medium leading-7">Рассадка</span>
          <span className={`mt-1 block text-[15px] leading-5 ${accent ? "text-gold-light" : "text-soft"}`}>{text}</span>
        </span>
        <ChevronRight size={18} strokeWidth={1.5} className="shrink-0 text-soft" aria-hidden />
      </span>
    </button>
  );
}

/** Бирка на подарке: светлая, когда внутри ждёт имя, и тёмная, пока ждать нечего */
function GiftTag({ text, accent, onClick }: { text: string; accent?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press relative block w-full text-left">
      <span className={`flex min-h-26 flex-col justify-center rounded-r-2xl py-5 pl-20 pr-5 [clip-path:polygon(2.4rem_0,100%_0,100%_100%,2.4rem_100%,0_70%,0_30%)] ${accent ? "bg-gold-light text-night" : "bg-raised"}`}>
        <span className="font-display text-[24px] font-medium leading-7">Тайный друг</span>
        <span className={`mt-1 text-[15px] leading-5 ${accent ? "" : "text-soft"}`}>{text}</span>
      </span>
      {/* отверстие и лента */}
      <svg aria-hidden viewBox="0 0 96 104" className="pointer-events-none absolute left-0 top-1/2 h-26 w-24 -translate-y-1/2 overflow-visible" fill="none">
        <circle cx="38" cy="52" r="9" fill="var(--color-night)" />
        <path d="M38 52C26 34 12 26-18 30M38 52C24 60 8 70-18 62" stroke="#a63d3a" strokeWidth="4" strokeLinecap="round" />
      </svg>
    </button>
  );
}

function seatingText(me: Me, seats: PublicSeatMap | null): { text: string; accent?: boolean } {
  if (!me.seating) return { text: "Доступна участникам закрытого канала" };
  if (!seats) return { text: "Загружаем…" };
  if (!me.preview && seats.opensAt) return { text: `Откроется: ${openingLabel(seats.opensAt)}. Зал уже можно осмотреть` };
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

function Countdown() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(t);
  }, []);
  const minutes = Math.floor((EVENT_START.getTime() - now) / 60_000);
  if (minutes < 0) return minutes > -300 ? <p className="mt-1 text-[16px] text-gold-light">Вечер идёт прямо сейчас</p> : null;
  const [d, h, m] = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24, minutes % 60];
  const parts = ([
    [d, plural(d, ["день", "дня", "дней"])],
    [h, plural(h, ["час", "часа", "часов"])],
    [m, plural(m, ["минута", "минуты", "минут"])],
  ] as const).filter(([n]) => n > 0);
  // за несколько дней минуты только мешают
  return <p className="mt-1 text-[16px] tabular-nums text-ivory/80">{parts.length ? `До начала ${parts.slice(0, 2).map((p) => p.join("\u00a0")).join(" ")}` : "Начинаем"}</p>;
}

function Ticket({ name, table, seat, onShow }: { name: string; table: number; seat: number; onShow: () => void }) {
  const notch = "absolute top-1/2 h-5 w-5 -translate-y-1/2 rounded-full bg-night";
  return (
    <section className="rise relative rounded-2xl bg-gold-light text-night [animation-delay:60ms]" aria-label="Ваш билет">
      <div className="px-5 pb-4 pt-5">
        <p className="text-[14px] text-night/75">Ваш билет</p>
        <p className="mt-0.5 font-display text-[24px] font-medium leading-7">{name}</p>
        <dl className="mt-4 grid grid-cols-3 gap-3">
          <Cell label="Стол" value={table} />
          <Cell label="Место" value={seat} />
          <Cell label="Начало" value={EVENT_TIME_LABEL} />
        </dl>
        <p className="mt-3 text-[14px] text-night/75">
          {EVENT_DATE_LABEL}, регистрация с {EVENT_CHECKIN_LABEL}
        </p>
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
        className="flex w-full items-center justify-between px-5 py-4 text-[15px] font-medium active:opacity-70"
      >
        Показать моё место <ChevronRight size={18} strokeWidth={1.5} aria-hidden />
      </button>
    </section>
  );
}

const Cell = ({ label, value }: { label: string; value: string | number }) => (
  <div>
    <dt className="text-[14px] text-night/75">{label}</dt>
    <dd className="font-display text-[24px] font-medium tabular-nums leading-tight">{value}</dd>
  </div>
);
