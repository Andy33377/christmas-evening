import { ArrowRight } from "lucide-react";
import type { CommsState } from "@/lib/comms/service";
import type { FriendAdminState } from "@/lib/friend/service";
import type { Guest } from "@/lib/guests/service";
import { StatusBadge } from "@/components/ui";
import { EVENT_START, plural } from "@/lib/time";
import { Card, Loading, Stat, useAdmin, useData, type SectionId } from "../kit";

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
  const failed = comms.data.counts.filter((c) => c.status === "FAILED").reduce((a, c) => a + c.count, 0);
  const f = friend.data;
  // eslint-disable-next-line react-hooks/purity -- «осталось дней» обновляется при каждой перерисовке
  const days = Math.max(0, Math.ceil((EVENT_START.getTime() - Date.now()) / 86_400_000));

  const people = (n: number) => `${n} ${plural(n, ["человек", "человека", "человек"])}`;
  const todo: { text: string; to: SectionId }[] = [];
  if (!list.length) todo.push({ text: "Импортируйте список участников", to: "guests" });
  if (review) todo.push({ text: `Проверьте контакты: ${people(review)}`, to: "guests" });
  if (verify) todo.push({ text: `Подтвердите аккаунты Telegram: ${people(verify)}`, to: "guests" });
  if (pending) todo.push({ text: `Не подтверждена регистрация: ${people(pending)}`, to: "guests" });
  if (list.length > 1 && f.status === "DRAFT") todo.push({ text: "Проведите жеребьёвку Тайного друга", to: "friend" });
  if (f.status === "GENERATED") todo.push({ text: f.valid ? "Опубликуйте результаты Тайного друга" : "Состав изменился: проведите жеребьёвку заново", to: "friend" });
  if (overview.state === "WAITING") todo.push({ text: "Откройте рассадку", to: "seating" });
  if (failed) todo.push({ text: `Не доставлено сообщений: ${failed}`, to: "comms" });
  if (comms.data.userbot.error) todo.push({ text: "UserBot остановлен: посмотрите причину", to: "comms" });

  return (
    <>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="До вечера" value={days} sub={plural(days, ["день", "дня", "дней"])} />
        <Stat label="В списке" value={list.length} sub={`в приложении ${linked}`} onClick={() => go("guests")} />
        <Stat label="Занято мест" value={overview.counts.taken} sub={`из ${overview.counts.total}, резерв ${overview.counts.reserved}`} onClick={() => go("seating")} />
        <Stat label="Тайный друг" value={f.counts.playing} sub={f.status === "PUBLISHED" ? `открыли ${f.counts.viewed}` : "пары не опубликованы"} onClick={() => go("friend")} />
      </div>
      <Card title="Что сделать" action={!todo.length && <StatusBadge tone="good">Всё готово</StatusBadge>}>
        <ul className="divide-y divide-line">
          {todo.map((t) => (
            <li key={t.text}>
              <button type="button" onClick={() => go(t.to)} className="flex w-full items-center gap-3 py-3 text-left text-[15px]">
                <span className="mr-auto">{t.text}</span>
                <ArrowRight size={18} aria-hidden className="shrink-0 text-soft" />
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
