import { useMemo, useState } from "react";
import { Send } from "lucide-react";
import { Notice, StatusBadge, type Tone } from "@/components/ui";
import type { CommsState } from "@/lib/comms/service";
import { renderTemplate, TEMPLATE_KEYS, TEMPLATES, unknownVars, type TemplateKey } from "@/lib/comms/templates";
import type { Guest } from "@/lib/guests/service";
import { formatEventTime } from "@/lib/time";
import { confirmAction } from "@/lib/telegram/webapp-client";
import { api } from "../api";
import { Btn, Card, Empty, Field, Input, Line, Loading, Segmented, Select, Switch, Textarea, useAdmin, useData } from "../kit";
import { BroadcastCard } from "./broadcast";
import { matches } from "./guests";

type Channel = "BOT" | "USERBOT";
const STATUS: Record<string, [string, Tone]> = {
  DRAFT: ["Черновик", "neutral"],
  QUEUED: ["В очереди", "gold"],
  SENDING: ["Отправляется", "gold"],
  SENT: ["Отправлено", "good"],
  FAILED: ["Не доставлено", "bad"],
  CANCELLED: ["Отменено", "neutral"],
};
const AUDIENCES: { id: string; label: string; test: (g: Guest) => boolean }[] = [
  { id: "all", label: "Все, кто не отменил участие", test: (g) => g.registration !== "CANCELLED" },
  { id: "unlinked", label: "Ещё не вошли в приложение", test: (g) => g.registration !== "CANCELLED" && g.link !== "LINKED" },
  { id: "noseat", label: "Подтверждены, но без места", test: (g) => g.registration === "CONFIRMED" && !g.seat },
  { id: "pending", label: "Регистрация ожидает", test: (g) => g.registration === "PENDING" },
  { id: "friend", label: "Участники Тайного друга", test: (g) => g.registration === "CONFIRMED" && g.game === "PARTICIPATING" },
  { id: "friend_closed", label: "Ещё не открыли Тайного друга", test: (g) => g.friendOpened === false },
];

/** Очередь UserBot. В рабочем режиме включение спрашивает подтверждение: сообщения уйдут настоящим людям. */
export function QueueLine({ data, refresh }: { data: CommsState; refresh: () => void }) {
  const { run } = useAdmin();
  const queued = data.counts.filter((c) => c.channel === "USERBOT" && ["QUEUED", "SENDING"].includes(c.status)).reduce((a, c) => a + c.count, 0);
  const live = data.userbot.mode === "live";
  return (
    <Line Icon={Send} title="Очередь рассылки" text={`${data.paused ? "Остановлена" : "Работает"}, ждёт отправки: ${queued}${live ? "" : ". Тестовый режим: людям ничего не уходит"}`}>
      <Switch
        label="Очередь рассылки"
        on={!data.paused}
        onChange={async (on) => {
          if (on && live && !(await confirmAction(`Запустить отправку? Сообщений в очереди: ${queued}. Они уйдут настоящим людям.`))) return;
          await run(() => api("comms", "POST", { action: on ? "resume" : "pause" }), on ? "Очередь запущена" : "Очередь остановлена");
          refresh();
        }}
      />
    </Line>
  );
}

export function CommsSection() {
  const { run } = useAdmin();
  const { data, offline, refresh } = useData<CommsState>("comms", 5000);
  const guests = useData<Guest[]>("guests");
  const [channel, setChannel] = useState<Channel>("USERBOT");
  // «Напомнить им» в разделе Тайного друга открывает сразу нужный список и шаблон
  const [preset] = useState(() => {
    try {
      const v = sessionStorage.getItem("comms-audience");
      sessionStorage.removeItem("comms-audience");
      return v;
    } catch {
      return null;
    }
  });
  const [template, setTemplate] = useState<TemplateKey>(preset === "friend_closed" ? "friend_reminder" : "invite");
  const [edited, setEdited] = useState<string | null>(null);
  const [audience, setAudience] = useState(preset ?? "unlinked");
  const [picked, setPicked] = useState<Set<number> | null>(null);
  const [query, setQuery] = useState("");
  const [skipped, setSkipped] = useState<Record<string, number> | null>(null);

  const people = useMemo(() => guests.data ?? [], [guests.data]);
  const recipients = useMemo(() => {
    const test = AUDIENCES.find((a) => a.id === audience)!.test;
    return picked ?? new Set(people.filter(test).map((g) => g.id));
  }, [people, audience, picked]);

  if (!data || !guests.data) return <Loading offline={offline} />;
  const body = edited ?? data.templates[template];
  const bad = unknownVars(body);
  const count = (ch: Channel, status: string) => data.counts.find((c) => c.channel === ch && c.status === status)?.count ?? 0;
  const drafts = count(channel, "DRAFT");
  const queued = count(channel, "QUEUED") + count(channel, "SENDING");
  const act = async (b: Record<string, unknown>, ok: string | ((r: never) => string)) => {
    const done = await run(() => api("comms", "POST", b), ok);
    refresh();
    return done;
  };

  /** Бот отправляет порциями: повторяем, пока очередь не кончится. */
  const sendBot = () =>
    run(async () => {
      const total = { sent: 0, failed: 0, waiting: false };
      for (;;) {
        const r = await api<{ sent: number; failed: number; more: boolean; waiting: boolean }>("comms", "POST", { action: "send_bot" });
        total.sent += r.sent;
        total.failed += r.failed;
        total.waiting = r.waiting;
        refresh();
        if (!r.more) return total;
      }
    }, (r: { sent: number; failed: number; waiting: boolean }) => `Отправлено: ${r.sent}, не доставлено: ${r.failed}.${r.waiting ? " Telegram просит подождать, повторите через минуту." : ""}`);

  return (
    <>
      <BroadcastCard />
      <Segmented
        label="Канал"
        value={channel}
        options={[
          { id: "USERBOT", label: "От организатора" },
          { id: "BOT", label: "От бота" },
        ]}
        onChange={(c) => {
          setChannel(c);
          setSkipped(null);
        }}
      />
      {channel === "USERBOT" ? (
        <Card
          title="UserBot"
          action={
            <StatusBadge tone={data.userbot.online ? (data.userbot.mode === "live" ? "good" : "gold") : "bad"}>
              {data.userbot.online ? (data.userbot.mode === "live" ? "Подключён" : "Тестовый режим") : "Не запущен"}
            </StatusBadge>
          }
          hint="Пишет от имени аккаунта организатора. Подходит для первого приглашения: бот не может написать человеку первым."
        >
          {data.userbot.error && <Notice tone="error">{data.userbot.error}</Notice>}
          <div className="-mx-4 -mb-2.5 sm:-mx-5">
            <QueueLine data={data} refresh={refresh} />
          </div>
        </Card>
      ) : (
        <Card title="Основной бот" hint="Пишет только тем, кто уже вошёл в приложение и запускал бота." />
      )}

      <Card title="Новая рассылка">
        <div className="space-y-4">
          <Field label="Шаблон">
            <Select
              value={template}
              onChange={(e) => {
                setTemplate(e.target.value as TemplateKey);
                setEdited(null);
              }}
            >
              {TEMPLATE_KEYS.map((k) => (
                <option key={k} value={k}>
                  {TEMPLATES[k].title}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Текст. Переменные: {имя}, {дата}, {время}, {сбор}, {ссылка}">
            <Textarea rows={7} maxLength={3500} value={body} onChange={(e) => setEdited(e.target.value)} />
          </Field>
          {bad.length > 0 && <Notice tone="error">Неизвестная переменная: {bad.map((v) => `{${v}}`).join(", ")}</Notice>}
          {body.trim() && !bad.length && (
            <div>
              <p className="mb-1 text-[13px] text-soft">Как увидит получатель</p>
              <p className="max-w-md whitespace-pre-wrap break-words rounded-2xl rounded-bl-md bg-raised px-4 py-3 text-[15px] leading-relaxed">
                {renderTemplate(body, { name: "Имя Фамилия", link: "https://t.me/…личная ссылка" })}
              </p>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Btn disabled={!body.trim() || bad.length > 0} onClick={() => act({ action: "test", body }, "Проверочное сообщение пришло вам в чат с ботом")}>
              Проверить на себе
            </Btn>
            {template !== "custom" && (
              <Btn disabled={edited === null || bad.length > 0} onClick={() => act({ action: "save_template", key: template, body }, "Шаблон сохранён")}>
                Сохранить шаблон
              </Btn>
            )}
          </div>

          <Field label="Кому">
            <Select
              value={audience}
              onChange={(e) => {
                setAudience(e.target.value);
                setPicked(null);
                if (e.target.value === "friend_closed") {
                  setTemplate("friend_reminder");
                  setEdited(null);
                }
              }}
            >
              {AUDIENCES.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} ({people.filter(a.test).length})
                </option>
              ))}
            </Select>
          </Field>
          <details>
            <summary className="cursor-pointer text-[14px] text-gold-light">Выбрать людей вручную. Сейчас выбрано: {recipients.size}</summary>
            <div className="mt-3 flex gap-2">
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск" aria-label="Поиск получателей" />
              <Btn onClick={() => setPicked(new Set())}>Снять всех</Btn>
            </div>
            <ul className="mt-2 max-h-72 overflow-auto">
              {people
                .filter((g) => matches(g, query.trim()))
                .map((g) => (
                  <li key={g.id}>
                    <label className="flex cursor-pointer items-center gap-3 py-2 text-[14px]">
                      <input
                        type="checkbox"
                        className="h-5 w-5 accent-gold"
                        checked={recipients.has(g.id)}
                        onChange={() => {
                          const next = new Set(recipients);
                          if (!next.delete(g.id)) next.add(g.id);
                          setPicked(next);
                        }}
                      />
                      {g.fullName}
                    </label>
                  </li>
                ))}
            </ul>
          </details>
          <Btn
            kind="main"
            disabled={!recipients.size || !body.trim() || bad.length > 0}
            onClick={() =>
              run(async () => {
                const r = await api<{ created: number; skipped: Record<string, number> }>("comms", "POST", { action: "draft", channel, template, body, participantIds: [...recipients] });
                setSkipped(r.skipped);
                refresh();
                return r;
              }, (r: { created: number }) => `Подготовлено сообщений: ${r.created}. Пока ничего не отправлено.`)
            }
          >
            Подготовить сообщения
          </Btn>
          {skipped && Object.keys(skipped).length > 0 && (
            <p className="text-[14px] text-soft">
              Пропущены:{" "}
              {Object.entries(skipped)
                .map(([why, n]) => `${why} — ${n}`)
                .join("; ")}
            </p>
          )}
        </div>
      </Card>

      {(drafts > 0 || queued > 0) && (
        <Card title={drafts ? `Ждут вашего подтверждения: ${drafts}` : `В очереди: ${queued}`}>
          <div className="flex flex-wrap gap-2">
            {drafts > 0 && (
              <Btn
                kind="main"
                onClick={async () => {
                  if (!(await confirmAction(channel === "BOT" ? `Отправить через бота сообщений: ${drafts}?` : `Поставить в очередь UserBot сообщений: ${drafts}?`))) return;
                  if ((await act({ action: "confirm", channel }, channel === "BOT" ? "Отправляем…" : "Сообщения в очереди. Они уйдут, когда очередь запущена.")) && channel === "BOT") sendBot();
                }}
              >
                {channel === "BOT" ? "Отправить" : "Подтвердить и поставить в очередь"}
              </Btn>
            )}
            {!drafts && channel === "BOT" && (
              <Btn kind="main" onClick={sendBot}>
                Продолжить отправку
              </Btn>
            )}
            <Btn
              kind="danger"
              onClick={async () => {
                if (await confirmAction("Отменить все неотправленные сообщения этого канала?")) act({ action: "cancel", channel }, (r: { count: number }) => `Отменено: ${r.count}`);
              }}
            >
              Отменить неотправленные
            </Btn>
          </div>
        </Card>
      )}

      <Card title="Журнал" action={<span className="text-[13px] text-soft">последние 100</span>}>
        {!data.messages.length && <Empty>Сообщений ещё не было</Empty>}
        <ul className="max-h-[32rem] divide-y divide-line overflow-auto text-[14px]">
          {data.messages.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
              <span className="mr-auto min-w-0">
                <span className="block">{m.name}</span>
                <span className="block text-[13px] text-soft">
                  {TEMPLATES[m.template as TemplateKey]?.title ?? m.template} · {m.channel === "BOT" ? "бот" : "UserBot"} · {formatEventTime(m.at)}
                </span>
                {m.error && <span className="block text-[13px] text-gold-light">{m.error}</span>}
              </span>
              <StatusBadge tone={STATUS[m.status][1]}>{STATUS[m.status][0]}</StatusBadge>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
