import Image from "next/image";
import { Armchair, Check, Download, Gift, Megaphone, MessageCircle, Settings, UserCheck, Users, type LucideIcon } from "lucide-react";
import type { CommsState } from "@/lib/comms/service";
import type { FriendAdminState } from "@/lib/friend/service";
import type { Guest } from "@/lib/guests/service";
import { Snowfall } from "@/components/app/winter";
import { EVENT_DATE_LABEL, EVENT_START, EVENT_TIME_LABEL, plural } from "@/lib/time";
import { Group, Line, Loading, useAdmin, useData, type SectionId } from "../kit";

const FRIEND_STATUS: Record<FriendAdminState["status"], string> = { DRAFT: "Пары не составлены", GENERATED: "Ждёт публикации", PUBLISHED: "Опубликован" };

export function OverviewSection() {
  const { overview, go } = useAdmin();
  const guests = useData<Guest[]>("guests");
  const friend = useData<FriendAdminState>("friend");
  const comms = useData<CommsState>("comms");
  if (!guests.data || !friend.data || !comms.data) return <Loading offline={guests.offline} />;

  const list = guests.data;
  const count = (f: (g: Guest) => boolean) => list.filter(f).length;
  const review = count((g) => !!g.reviewReason);
  const verify = count((g) => g.link === "VERIFICATION_REQUIRED");
  const pending = count((g) => g.registration === "PENDING");
  const linked = count((g) => g.link === "LINKED");
  const messages = (...statuses: string[]) => comms.data!.counts.filter((c) => statuses.includes(c.status)).reduce((a, c) => a + c.count, 0);
  const failed = messages("FAILED");
  const waiting = messages("DRAFT", "QUEUED", "SENDING");
  const f = friend.data;
  // календарные дни, как на главной: полночь 26 декабря — за 16,5 часов до начала
  // eslint-disable-next-line react-hooks/purity -- «осталось дней» обновляется при каждой перерисовке
  const days = Math.max(0, Math.ceil((EVENT_START.getTime() - 16.5 * 3_600_000 - Date.now()) / 86_400_000));

  const people = (n: number) => `${n} ${plural(n, ["человек", "человека", "человек"])}`;
  const todo: { text: string; sub?: string; to: SectionId; Icon: LucideIcon }[] = [];
  if (!list.length) todo.push({ text: "Импортируйте список участников", to: "guests", Icon: Users });
  if (review) todo.push({ text: "Проверьте контакты", sub: people(review), to: "guests", Icon: Users });
  if (verify) todo.push({ text: "Подтвердите аккаунты Telegram", sub: people(verify), to: "guests", Icon: UserCheck });
  if (pending) todo.push({ text: "Подтвердите регистрацию", sub: people(pending), to: "guests", Icon: UserCheck });
  if (list.length > 1 && f.status === "DRAFT") todo.push({ text: "Проведите жеребьёвку Тайного друга", to: "friend", Icon: Gift });
  if (f.status === "GENERATED") todo.push({ text: f.valid ? "Опубликуйте результаты Тайного друга" : "Состав изменился: проведите жеребьёвку заново", to: "friend", Icon: Gift });
  if (overview.state === "WAITING") todo.push({ text: "Откройте рассадку", to: "seating", Icon: Armchair });
  if (failed) todo.push({ text: "Проверьте недоставленные сообщения", sub: `${failed}`, to: "comms", Icon: MessageCircle });
  if (comms.data.userbot.error) todo.push({ text: "UserBot остановлен: посмотрите причину", to: "comms", Icon: MessageCircle });

  const rings = [
    { label: "Места заняты", value: overview.counts.taken, of: overview.counts.total, color: "#d8c096" },
    { label: "Вошли в приложение", value: linked, of: list.length, color: "#7fbf98" },
    { label: "Открыли подарок", value: f.counts.viewed, of: f.counts.assigned, color: "#d98a7a" },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="relative h-44 overflow-hidden rounded-[26px] sm:h-52">
        <Image src="/winter.webp" alt="" fill sizes="(min-width: 1024px) 500px, 100vw" unoptimized className="object-cover object-[50%_58%]" />
        <div className="absolute inset-0 bg-linear-to-t from-night/90 via-night/25 to-transparent" />
        <Snowfall className="absolute inset-0 h-full w-full" />
        <div className="absolute inset-0 flex flex-col items-start justify-between p-4">
          <p className="order-2 font-display text-[22px] font-medium leading-tight">
            {EVENT_DATE_LABEL}, {EVENT_TIME_LABEL}
          </p>
          <p className="glass self-end rounded-full px-3.5 py-1.5 text-[14px] font-semibold text-gold-light">{days ? `${days} ${plural(days, ["день", "дня", "дней"])} до вечера` : "Сегодня"}</p>
        </div>
      </section>

      <section className="flex items-center gap-5 rounded-[26px] bg-surface p-4">
        <Rings rings={rings} />
        <dl className="min-w-0 space-y-2.5">
          {rings.map((r) => (
            <div key={r.label}>
              <dt className="text-[13px] text-soft">{r.label}</dt>
              <dd className="text-[20px] font-bold leading-tight tracking-[-0.02em] tabular-nums" style={{ color: r.color }}>
                {r.value}
                <span className="text-[14px] font-medium text-soft"> из {r.of}</span>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid grid-cols-2 gap-3 lg:col-span-2 lg:grid-cols-4">
        <Widget Icon={Users} label="Участники" value={list.length} sub={pending ? `${pending} ${plural(pending, ["ожидает", "ожидают", "ожидают"])}` : "в списке"} onClick={() => go("guests")} />
        <Widget Icon={Armchair} label="Свободно" value={overview.counts.free} sub={`${overview.counts.reserved} в резерве`} onClick={() => go("seating")} />
        <Widget Icon={Gift} label="Тайный друг" value={f.counts.playing} sub={FRIEND_STATUS[f.status]} onClick={() => go("friend")} />
        <Widget Icon={MessageCircle} label="Сообщения" value={messages("SENT")} sub={waiting ? `${waiting} ${plural(waiting, ["ждёт", "ждут", "ждут"])} отправки` : "отправлено"} onClick={() => go("comms")} />
      </div>

      <Group title="Что сделать">
        {todo.map((t) => (
          <Line key={t.text} Icon={t.Icon} title={t.text} text={t.sub} chevron onClick={() => go(t.to)} />
        ))}
        {!todo.length && <Line Icon={Check} title="Всё готово" text="Срочных дел нет" />}
      </Group>
      <Group title="Ещё">
        <Line Icon={Megaphone} title="Объявления" chevron onClick={() => go("announcements")} />
        <Line Icon={Download} title="Экспорт" chevron onClick={() => go("export")} />
        <Line Icon={Settings} title="Настройки" chevron onClick={() => go("settings")} />
      </Group>
    </div>
  );
}

function Rings({ rings }: { rings: { label: string; value: number; of: number; color: string }[] }) {
  return (
    <svg viewBox="0 0 120 120" aria-hidden className="h-34 w-34 shrink-0 -rotate-90">
      {rings.map((r, i) => {
        const share = r.of ? Math.min(1, r.value / r.of) : 0;
        const p = { cx: 60, cy: 60, r: 52 - i * 15, fill: "none", stroke: r.color, strokeWidth: 12, pathLength: 1 };
        return (
          <g key={r.label}>
            <circle {...p} strokeOpacity={0.16} />
            {share > 0 && <circle {...p} className="ring" strokeLinecap="round" strokeDasharray="1 1" strokeDashoffset={1 - share} style={{ animationDelay: `${i * 0.12}s` }} />}
          </g>
        );
      })}
    </svg>
  );
}

function Widget({ Icon, label, value, sub, onClick }: { Icon: LucideIcon; label: string; value: number; sub: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="press rounded-[26px] bg-surface p-4 text-left">
      <span className="flex items-center gap-2 text-[14px] font-medium text-soft">
        <Icon size={18} aria-hidden className="text-gold" /> {label}
      </span>
      <span className="mt-2 block text-[34px] font-bold leading-none tracking-[-0.03em] tabular-nums">{value}</span>
      <span className="mt-1.5 block text-[13px] leading-snug text-soft">{sub}</span>
    </button>
  );
}
