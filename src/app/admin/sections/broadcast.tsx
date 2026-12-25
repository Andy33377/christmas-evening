import { useState } from "react";
import { BROADCAST_BUTTON, BROADCAST_IMAGE, BROADCAST_TEXT } from "@/lib/broadcast/text";
import type { BroadcastState } from "@/lib/broadcast/service";
import { formatEventTime } from "@/lib/time";
import { confirmAction } from "@/lib/telegram/webapp-client";
import { api } from "../api";
import { Btn, Card, Field, Textarea, useAdmin, useData } from "../kit";

type Portion = { sent: number; failed: number; more: boolean; wait: number };

/** Рассылка всем, кто открывал бота: баннер, текст и кнопка, которая открывает рассадку */
export function BroadcastCard() {
  const { run } = useAdmin();
  const { data, refresh } = useData<BroadcastState>("broadcast", 5000);
  const [text, setText] = useState(BROADCAST_TEXT);
  if (!data) return null;
  const { last } = data;

  const sendAll = async () => {
    const total = { sent: 0, failed: 0, wait: 0 };
    for (;;) {
      const r = await api<Portion>("broadcast", "POST", { action: "send" });
      total.sent += r.sent;
      total.failed += r.failed;
      total.wait = r.wait;
      refresh();
      if (!r.more || r.wait) return total;
    }
  };
  const done = (r: { sent: number; failed: number; wait: number }) => `Отправлено: ${r.sent}, не доставлено: ${r.failed}.${r.wait ? ` Telegram просит подождать ${r.wait} с, затем нажмите «Продолжить отправку».` : ""}`;

  return (
    <Card title="Рассылка всем, кто открывал бота" hint="Бот может написать только тем, кто нажимал «Запустить» и не заблокировал его. Написавшим «стоп» не отправляем.">
      <div className="space-y-4">
        <Field label="Текст. Чтобы выделить жирным, поставьте **звёздочки**">
          <Textarea rows={12} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        <div>
          <p className="mb-1 text-[13px] text-soft">Как увидит получатель</p>
          <div className="max-w-md">
            <div className="overflow-hidden rounded-2xl bg-raised">
              {/* eslint-disable-next-line @next/next/no-img-element -- ровно тот файл, который получит Telegram */}
              <img src={BROADCAST_IMAGE} alt="Баннер «Выберите место»" width={1280} height={720} className="h-auto w-full" />
              <p className="whitespace-pre-wrap break-words px-4 py-3 text-[15px] leading-relaxed">
                {text.split(/(\*\*[^*\n]+\*\*)/).map((part, i) => (i % 2 ? <b key={i}>{part.slice(2, -2)}</b> : part))}
              </p>
            </div>
            <p className="mt-1.5 rounded-xl bg-ivory/12 py-2.5 text-center text-[15px] font-medium">{BROADCAST_BUTTON}</p>
          </div>
        </div>
        {last && (
          <p className="text-[14px] text-soft">
            Последняя рассылка {formatEventTime(last.at)}: отправлено {last.sent}, не доставлено {last.failed}
            {last.queued > 0 && `, ждут ${last.queued}`}
            {last.cancelled > 0 && `, отменено ${last.cancelled}`}.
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
            <Btn
              kind="main"
              disabled={!text.trim() || !data.audience}
              onClick={async () => {
                if (!(await confirmAction(`Отправить от бота всем, кто его открывал? Получателей: ${data.audience}. Сообщение уйдёт сразу.`))) return;
                await run(async () => {
                  await api("broadcast", "POST", { action: "start", body: text });
                  return sendAll();
                }, done);
                refresh();
              }}
            >
              Отправить всем ({data.audience})
            </Btn>
          )}
          <Btn disabled={!text.trim()} onClick={() => run(() => api("broadcast", "POST", { action: "test", body: text }), "Отправлено вам в личный чат с ботом")}>
            Прислать только мне
          </Btn>
        </div>
      </div>
    </Card>
  );
}
