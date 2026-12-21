import type { AnnouncementView } from "@/lib/announcements";
import { formatEventTime } from "@/lib/time";
import { confirmAction } from "@/lib/telegram/webapp-client";
import { api } from "../api";
import { Btn, Card, Empty, Field, Input, Loading, Textarea, useAdmin, useData } from "../kit";

export function AnnouncementsSection() {
  const { run } = useAdmin();
  const { data, offline, refresh } = useData<AnnouncementView[]>("announcements");
  if (!data) return <Loading offline={offline} />;
  return (
    <>
      <Card title="Новое объявление" hint="Появится на главном экране приложения у всех участников. Уведомление при этом не отправляется.">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const ok = await run(() => api("announcements", "POST", Object.fromEntries(new FormData(form))), "Объявление опубликовано");
            if (ok) form.reset();
            refresh();
          }}
        >
          <Field label="Заголовок">
            <Input name="title" required maxLength={100} />
          </Field>
          <Field label="Текст">
            <Textarea name="body" required maxLength={1000} rows={4} />
          </Field>
          <Btn type="submit" kind="main">
            Опубликовать
          </Btn>
        </form>
      </Card>
      <Card title="Опубликованные">
        {!data.length && <Empty>Объявлений пока нет</Empty>}
        <ul className="divide-y divide-line">
          {data.map((a) => (
            <li key={a.id} className="flex items-start gap-3 py-3">
              <div className="mr-auto min-w-0">
                <p className="font-medium">{a.title}</p>
                <p className="whitespace-pre-wrap break-words text-[14px] leading-relaxed text-soft">{a.body}</p>
                <p className="mt-1 text-[12px] tabular-nums text-soft">{formatEventTime(a.createdAt)}</p>
              </div>
              <Btn
                kind="danger"
                onClick={async () => {
                  if (!(await confirmAction(`Удалить объявление «${a.title}»?`))) return;
                  await run(() => api(`announcements/${a.id}`, "DELETE"), "Объявление удалено");
                  refresh();
                }}
              >
                Удалить
              </Btn>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
