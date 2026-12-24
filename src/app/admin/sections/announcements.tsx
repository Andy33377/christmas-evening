import { useState } from "react";
import type { AnnouncementView } from "@/lib/announcements";
import { formatEventTime } from "@/lib/time";
import { confirmAction } from "@/lib/telegram/webapp-client";
import type { GroupPostState } from "@/lib/group-post";
import { api } from "../api";
import { Btn, Card, Empty, Field, Input, Loading, Textarea, btnClass, useAdmin, useData } from "../kit";

const GROUP_LINK = `https://t.me/${process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? ""}?startgroup=post`;
const DRAFT = `🎄 Друзья, Рождественский вечер уже совсем скоро!

🎁 Играете в Тайного друга? Нажмите кнопку под этим сообщением: там имя человека, которому вы готовите подарок. Если видите «Проверяем привязку», подождите пару минут. Никому не говорите, кто вам попался 🤫

🪑 Рассадка открыта! Во вкладке «Рассадка» нажмите на стол, выберите свободный стул, затем «Зарезервировать» и напишите имя и фамилию. Одно место на человека. Если передумали, от места можно отказаться и выбрать другое. Нажмите на занятый стул, чтобы увидеть, чьё это место, и написать человеку.

📅 Ждём вас 26 декабря: регистрация с 16:00, начало в 17:00.`;

/** Пост в группу от имени бота, под ним кнопка, которая открывает «Тайный друг» */
function GroupPost() {
  const { run } = useAdmin();
  const { data, refresh } = useData<GroupPostState>("group-post");
  const [text, setText] = useState(DRAFT);
  if (!data) return null;
  const send = async (to: "me" | "group", ok: string) => {
    await run(() => api("group-post", "POST", { to, text }), ok);
    refresh();
  };
  return (
    <Card title="Пост в группу" hint="Отправит бот, под текстом будет кнопка «Открыть Тайного друга».">
      <p className="mb-3 text-[14px] leading-relaxed text-soft">
        {data.group ? `Куда: ${data.group}.` : "Группа не подключена. Назначьте бота администратором группы, и она подключится сама. Если бот там уже есть, нажмите «Подключить группу» и выберите её. Если вы анонимный администратор группы, на это время выключите анонимность."}
        {data.postedAt && ` Последний пост: ${formatEventTime(data.postedAt)}.`}
      </p>
      <Textarea aria-label="Сообщение для группы" value={text} onChange={(e) => setText(e.target.value)} maxLength={4000} rows={13} />
      <div className="mt-3 flex flex-wrap gap-2">
        {data.group && (
          <Btn
            kind="main"
            disabled={!text.trim()}
            onClick={async () => {
              if (await confirmAction(`Отправить пост от имени бота? Куда: ${data.group}. Его увидят все.`)) send("group", "Пост отправлен");
            }}
          >
            Отправить в группу
          </Btn>
        )}
        <Btn disabled={!text.trim()} onClick={() => send("me", "Отправлено вам в личный чат с ботом")}>
          Сначала прислать мне
        </Btn>
        <a href={GROUP_LINK} target="_blank" rel="noreferrer" className={btnClass(data.group ? "plain" : "main")}>
          {data.group ? "Сменить группу" : "Подключить группу"}
        </a>
      </div>
    </Card>
  );
}

export function AnnouncementsSection() {
  const { run } = useAdmin();
  const { data, offline, refresh } = useData<AnnouncementView[]>("announcements");
  if (!data) return <Loading offline={offline} />;
  return (
    <>
      <GroupPost />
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
