import { useState } from "react";
import { BROADCASTS, type BroadcastKind } from "@/lib/broadcast/text";
import type { BroadcastState } from "@/lib/broadcast/service";
import { formatEventTime } from "@/lib/time";
import { confirmAction } from "@/lib/telegram/webapp-client";
import { api, ApiError } from "../api";
import { Btn, Card, Field, Textarea, useAdmin, useData } from "../kit";

type Portion = { sent: number; failed: number; more: boolean; wait: number };

const KINDS = (["quest", "gifts", "open", "soon"] as const).map((id) => ({ id, label: BROADCASTS[id].label }));

/** Баннер, текст и кнопка в приложение: постом в группу и сообщением в бот */
export function BroadcastCard() {
  const { run } = useAdmin();
  const { data, refresh } = useData<BroadcastState>("broadcast", 5000);
  const [kind, setKind] = useState<BroadcastKind>("quest");
  const [texts, setTexts] = useState<Record<BroadcastKind, string>>({ quest: BROADCASTS.quest.text, gifts: BROADCASTS.gifts.text, open: BROADCASTS.open.text, soon: BROADCASTS.soon.text });
  const text = texts[kind];
  if (!data) return null;
  const { last, group } = data;
  const message = { kind, body: text };
  const onlyFriends = BROADCASTS[kind].to === "friends";
  const count = onlyFriends ? data.friends : data.audience;
  const whom = onlyFriends ? "участникам Тайного друга" : "всем";

  const sendAll = async () => {
    const total = { sent: 0, failed: 0, wait: 0 };
    let waits = 0;
    for (;;) {
      const r = await api<Portion>("broadcast", "POST", { action: "send" });
      total.sent += r.sent;
      total.failed += r.failed;
      total.wait = r.wait;
      refresh();
      if (!r.more) return total;
      // Telegram просит паузу — ждём и продолжаем сами; долгую паузу оставляем человеку
      if (r.wait) {
        if (r.wait > 60 || ++waits > 5) return total;
        await new Promise((next) => setTimeout(next, r.wait * 1000));
      }
    }
  };
  const done = (r: { sent: number; failed: number; wait: number }) => `Отправлено: ${r.sent}, не доставлено: ${r.failed}.${r.wait ? ` Telegram просит подождать ${r.wait} с, затем нажмите «Продолжить отправку».` : ""}`;

  const early = kind === "open" && !data.seatingOpen;
  const ask = (question: string) => confirmAction(`${early ? "Рассадка ещё закрыта: занять место пока нельзя. " : ""}${question}`);
  const toGroup = () => api("broadcast", "POST", { action: "group", ...message });
  const toBot = async () => {
    await api("broadcast", "POST", { action: "start", ...message });
    return sendAll();
  };
  // сначала группа: если она не приняла пост, в личные сообщения ничего не уходит и можно спокойно повторить
  const toBoth = async () => {
    await toGroup();
    try {
      return `Пост в группе. В боте: ${done(await toBot())}`;
    } catch (e) {
      if (e instanceof ApiError) return `Пост в группе. В боте не отправлено: ${e.message}`;
      throw e;
    }
  };
  const empty = !text.trim();

  return (
    <Card title="Рассылка в группу и в бот" hint="Бот может написать только тем, кто нажимал «Запустить» и не заблокировал его. Написавшим «стоп» не отправляем.">
      <div className="space-y-4">
        <div role="group" aria-label="Какая рассылка" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              aria-pressed={kind === k.id}
              onClick={() => setKind(k.id)}
              className={`h-11 whitespace-nowrap rounded-full px-1 text-[13px] font-medium transition-colors ${kind === k.id ? "bg-ivory/18 text-ivory" : "bg-ivory/7 text-soft"}`}
            >
              {k.label}
            </button>
          ))}
        </div>
        {early && <p className="text-[14px] text-ivory">Рассадка сейчас закрыта. Сначала откройте её в разделе «Рассадка».</p>}
        {onlyFriends && (
          <p className="text-[14px] text-ivory">
            В бот уйдёт только тем, кому выпал Тайный друг: {data.friends}.
            {data.friendsMissing > 0 && ` Ещё ${data.friendsMissing} не входили в приложение, бот им написать не может. Они увидят пост в группе.`}
          </p>
        )}
        <Field label="Текст. Чтобы выделить жирным, поставьте **звёздочки**">
          <Textarea rows={12} maxLength={1000} value={text} onChange={(e) => setTexts({ ...texts, [kind]: e.target.value })} />
        </Field>
        <div>
          <p className="mb-1 text-[13px] text-soft">Как увидит получатель</p>
          <div className="max-w-md">
            <div className="overflow-hidden rounded-2xl bg-raised">
              {/* eslint-disable-next-line @next/next/no-img-element -- ровно тот файл, который получит Telegram */}
              <img src={BROADCASTS[kind].image} alt={`Баннер «${BROADCASTS[kind].label}»`} width={1280} height={720} className="h-auto w-full" />
              <p className="whitespace-pre-wrap break-words px-4 py-3 text-[15px] leading-relaxed">
                {text.split(/(\*\*[^*\n]+\*\*)/).map((part, i) => (i % 2 ? <b key={i}>{part.slice(2, -2)}</b> : part))}
              </p>
            </div>
            <p className="mt-1.5 rounded-xl bg-ivory/12 py-2.5 text-center text-[15px] font-medium">{BROADCASTS[kind].button}</p>
          </div>
        </div>
        <p className="text-[14px] text-soft">
          {group ? `Группа: ${group}.` : "Группа не подключена. Это делается в разделе «Объявления»."}
          {data.postedAt && ` Последний пост: ${formatEventTime(data.postedAt)}.`}
        </p>
        {last && (
          <p className="text-[14px] text-soft">
            Последняя рассылка {formatEventTime(last.at)}: отправлено {last.sent}, не доставлено {last.failed}
            {last.queued > 0 && `, ждут ${last.queued}`}
            {last.cancelled > 0 && `, отменено ${last.cancelled}`}.
            {last.errors.length > 0 && ` Почему не дошло: ${last.errors.join("; ")}.`}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {last && last.queued > 0 ? (
            <>
              <Btn kind="main" onClick={() => run(sendAll, done)}>
                Продолжить отправку
              </Btn>
              <Btn
                kind="danger"
                onClick={async () => {
                  if (!(await confirmAction("Отменить то, что ещё не отправлено?"))) return;
                  await run(() => api("broadcast", "POST", { action: "cancel" }), (r: { count: number }) => `Отменено: ${r.count}`);
                  refresh();
                }}
              >
                Отменить остальное
              </Btn>
            </>
          ) : (
            <>
              {group && (
                <Btn
                  kind="main"
                  disabled={empty || !count}
                  onClick={async () => {
                    if (!(await ask(`Отправить пост в «${group}» и сообщение ${whom} в боте? Получателей в боте: ${count}. Всё уйдёт сразу.`))) return;
                    await run(toBoth, (r: string) => r);
                    refresh();
                  }}
                >
                  В группу и {whom} в боте ({count})
                </Btn>
              )}
              <Btn
                kind={group ? "plain" : "main"}
                disabled={empty || !count}
                onClick={async () => {
                  if (!(await ask(`Отправить от бота ${onlyFriends ? whom : "всем, кто его открывал"}? Получателей: ${count}. Сообщение уйдёт сразу.`))) return;
                  await run(toBot, done);
                  refresh();
                }}
              >
                Только в бот ({count})
              </Btn>
            </>
          )}
          {group && (
            <Btn
              disabled={empty}
              onClick={async () => {
                if (!(await ask(`Отправить пост от имени бота в «${group}»? Его увидят все.`))) return;
                await run(toGroup, "Пост отправлен в группу");
                refresh();
              }}
            >
              Только в группу
            </Btn>
          )}
          <Btn disabled={empty} onClick={() => run(() => api("broadcast", "POST", { action: "test", ...message }), "Отправлено вам в личный чат с ботом")}>
            Прислать только мне
          </Btn>
        </div>
      </div>
    </Card>
  );
}
