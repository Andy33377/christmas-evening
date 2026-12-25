import { useState } from "react";
import { Check, Users } from "lucide-react";
import { StatusBadge } from "@/components/ui";
import type { FriendAdminState } from "@/lib/friend/service";
import { formatEventTime } from "@/lib/time";
import { confirmAction } from "@/lib/telegram/webapp-client";
import { api, ApiError, download, inTelegram } from "../api";
import { Btn, Card, Empty, Line, Loading, Select, Stats, Switch, useAdmin, useData } from "../kit";

const HISTORY: Record<string, string> = {
  friend_generate: "Проведена жеребьёвка",
  friend_publish: "Результаты опубликованы",
  friend_archive: "Игра закрыта",
  friend_withdraw: "Участник выведен",
  friend_add_late: "Участник добавлен после публикации",
  friend_exclude: "Добавлен запрет",
  friend_unexclude: "Запрет снят",
  friend_rule: "Изменено правило «парни не дарят парням»",
  friend_tag: "Участники отмечены списком",
  friend_reveal: "Просмотрены пары",
  friend_trial: "Запущена проба",
  friend_trial_end: "Проба закончена",
};

export function RuleLine({ data, refresh }: { data: FriendAdminState; refresh: () => void }) {
  const { run } = useAdmin();
  return (
    <Line Icon={Users} title="Парни не дарят парням">
      <Switch label="Парни не дарят парням" on={data.noMalePairs} onChange={(on) => run(() => api("friend", "POST", { action: "rule", on }), on ? "Правило включено" : "Правило выключено").then(refresh)} />
    </Line>
  );
}

/** После публикации: кто ещё не посмотрел, кому дарит. Их получатели могут остаться без подарка. */
function NotOpened({ f }: { f: FriendAdminState }) {
  const { go } = useAdmin();
  const left = f.notOpened.length;
  return (
    <Card
      title="Кто ещё не открыл"
      action={<StatusBadge tone={left ? "gold" : "good"}>{`Открыли ${f.counts.viewed} из ${f.counts.assigned}`}</StatusBadge>}
      hint={left ? "Эти люди ещё не посмотрели, кому дарят подарок. Пока они не откроют, их получатель может остаться без подарка. Кому именно, видно в «Все пары» у главного администратора." : undefined}
    >
      {!left ? (
        <Empty>Все открыли своего получателя</Empty>
      ) : (
        <>
          <ul className="max-h-80 divide-y divide-line overflow-auto text-[14px]">
            {f.notOpened.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-x-3 py-2">
                <span>{p.fullName}</span>
                <span className="text-soft">{[p.contact, !p.linked && "не входил(а) в приложение"].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
          <Btn
            className="mt-4"
            kind="main"
            onClick={() => {
              try {
                sessionStorage.setItem("comms-audience", "friend_closed");
              } catch {}
              go("comms");
            }}
          >
            Напомнить им
          </Btn>
        </>
      )}
    </Card>
  );
}

/** Что осталось сделать до запуска: организатор видит один следующий шаг */
function Steps({ f, untagged }: { f: FriendAdminState; untagged: number }) {
  const { go } = useAdmin();
  const drawn = f.status !== "DRAFT" && f.valid;
  const steps = [
    { done: f.counts.playing > 1, title: "Собрать участников", text: f.counts.playing > 1 ? `Играют ${f.counts.playing}` : "Участники → Импорт списка" },
    ...(f.noMalePairs ? [{ done: f.counts.playing > 1 && !untagged, title: "Отметить, кто парень, а кто девушка", text: untagged ? `Осталось ${untagged}` : "Все отмечены" }] : []),
    { done: drawn, title: "Провести жеребьёвку", text: "Участники её ещё не увидят" },
    { done: false, title: "Опубликовать", text: "Каждый увидит своего получателя" },
  ];
  const next = steps.findIndex((s) => !s.done);
  return (
    <Card title="Запуск игры">
      <ol className="space-y-3">
        {steps.map((s, i) => (
          <li key={s.title} aria-current={i === next ? "step" : undefined} className={`flex items-start gap-3 ${i > next ? "opacity-50" : ""}`}>
            <span aria-hidden className={`mt-px grid size-6 shrink-0 place-items-center rounded-full text-[13px] font-semibold tabular-nums ${s.done ? "bg-emerald text-ivory" : i === next ? "bg-ivory text-night" : "bg-ivory/9 text-soft"}`}>
              {s.done ? <Check size={14} /> : i + 1}
            </span>
            <span className="text-[15px] leading-snug">
              {s.title}
              <span className="block text-[13px] text-soft">{s.text}</span>
            </span>
          </li>
        ))}
      </ol>
      {next === 0 && (
        <Btn className="mt-4" onClick={() => go("guests")}>
          К участникам
        </Btn>
      )}
    </Card>
  );
}

export function FriendSection() {
  const { run, overview } = useAdmin();
  const { data: f, offline, refresh } = useData<FriendAdminState & { me: string }>("friend");
  const [person, setPerson] = useState("");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [tester, setTester] = useState("");
  const [shown, setShown] = useState("");
  const [pairs, setPairs] = useState<{ giver: string; receiver: string; opened: boolean }[] | null>(null);
  if (!f) return <Loading offline={offline} />;

  const act = async (body: Record<string, unknown>, ok: string | ((r: never) => string)) => {
    const done = await run(() => api("friend", "POST", body), ok);
    refresh();
    return done;
  };
  const testerId = tester || f.me;
  const chosen = f.players.find((p) => p.id === Number(person));
  const published = f.status === "PUBLISHED";
  const untagged = f.players.filter((p) => p.playing && !p.gender);
  const males = f.players.filter((p) => p.playing && p.gender === "MALE").length;
  const females = f.players.filter((p) => p.playing && p.gender === "FEMALE").length;
  const tag = async (id: number, gender: "MALE" | "FEMALE") => {
    await run(() => api(`guests/${id}`, "PATCH", { gender }), "");
    refresh();
  };
  const options = (list = f.players) =>
    list.map((p) => (
      <option key={p.id} value={p.id}>
        {p.fullName}
      </option>
    ));

  return (
    <>
      <Stats
        items={[
          { label: "Участвуют", value: f.counts.playing },
          { label: "Ожидают", value: f.counts.pending },
          { label: "Пар", value: f.counts.assigned },
          { label: "Открыли", value: f.counts.viewed },
        ]}
      />
      {(f.counts.pending > 0 || f.counts.unlinked > 0) && (
        <p className="px-4 text-[13px] leading-snug text-soft">
          {f.counts.pending > 0 && "Ожидающие в жеребьёвку не попадут. "}
          {f.counts.unlinked > 0 && `Ещё не входили в приложение: ${f.counts.unlinked}.`}
        </p>
      )}

      {!published && <Steps f={f} untagged={untagged.length} />}

      <Card
        title="Жеребьёвка"
        action={
          <StatusBadge tone={published ? "good" : f.status === "GENERATED" ? "gold" : "neutral"}>{published ? "Опубликована" : f.status === "GENERATED" ? "Готова к публикации" : "Не проведена"}</StatusBadge>
        }
      >
        <p className="mb-4 max-w-prose text-[14px] leading-relaxed text-soft">
          {published
            ? `Опубликована ${formatEventTime(f.publishedAt!)}. Каждый видит только своего получателя.`
            : f.status === "GENERATED"
              ? f.valid
                ? `Пары составлены: ${f.counts.assigned}. Участники их ещё не видят. Жеребьёвку можно повторить до публикации.`
                : "После жеребьёвки изменился состав или запреты. Проведите её заново."
              : "Каждый подтверждённый участник получит одного человека и будет подарен одним человеком. Пары случайные, себя получить нельзя."}
        </p>
        <div className="flex flex-wrap gap-2">
          {!published && (
            <Btn kind={f.status === "GENERATED" && f.valid ? "plain" : "main"} onClick={() => act({ action: "generate" }, (r: { count: number }) => `Готово, пар: ${r.count}. Участники их пока не видят.`)}>
              {f.status === "GENERATED" ? "Провести заново" : "Провести жеребьёвку"}
            </Btn>
          )}
          {f.status === "GENERATED" && (
            <Btn
              kind="main"
              disabled={!f.valid}
              onClick={async () => {
                if (await confirmAction(`Опубликовать результаты для ${f.counts.assigned} участников? Повторить жеребьёвку после этого нельзя.`)) act({ action: "publish" }, "Результаты опубликованы");
              }}
            >
              Опубликовать
            </Btn>
          )}
          {published && (
            <Btn
              kind="danger"
              onClick={async () => {
                if (await confirmAction("Закрыть игру? Участники перестанут видеть своих получателей, пары уйдут в архив.")) act({ action: "archive" }, "Игра закрыта");
              }}
            >
              Закрыть игру
            </Btn>
          )}
        </div>
      </Card>

      {published && <NotOpened f={f} />}

      <Card>
        <div className="-mx-4 -mt-2.5 sm:-mx-5">
          <RuleLine data={f} refresh={refresh} />
        </div>
        <p className="max-w-prose text-[14px] leading-relaxed text-soft">Парню всегда достаётся девушка, девушкам — кто угодно. Парней должно быть не больше, чем девушек.</p>
        {f.noMalePairs && (
          <p className="mt-3 text-[14px] tabular-nums text-soft">
            Парней {males}, девушек {females}
            {untagged.length > 0 && `, осталось отметить: ${untagged.length}`}
          </p>
        )}
        {f.noMalePairs && untagged.length > 0 && (
          <ul aria-label="Отметить участников" className="mt-2 max-h-96 divide-y divide-line overflow-auto text-[14px]">
            {untagged.map((p) => (
              <li key={p.id} className="flex items-center gap-2 py-2">
                <span className="mr-auto">{p.fullName}</span>
                <Btn aria-label={`${p.fullName}: парень`} onClick={() => tag(p.id, "MALE")}>
                  Парень
                </Btn>
                <Btn aria-label={`${p.fullName}: девушка`} onClick={() => tag(p.id, "FEMALE")}>
                  Девушка
                </Btn>
              </li>
            ))}
          </ul>
        )}
        {f.noMalePairs && untagged.length > 1 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Btn
              onClick={async () => {
                if (await confirmAction(`Отметить девушками всех оставшихся (${untagged.length})? Сначала отметьте в списке каждого парня.`))
                  act({ action: "tag", ids: untagged.map((p) => p.id), gender: "FEMALE" }, (r: { count: number }) => `Отмечено: ${r.count}`);
              }}
            >
              Остальные — девушки
            </Btn>
            <span className="text-[13px] text-soft">Быстрее так: отметьте парней, потом нажмите сюда.</span>
          </div>
        )}
      </Card>

      {published && (
        <Card title="Изменить состав" hint="Меняется минимум пар: остальные участники сохраняют своих получателей.">
          <div className="flex flex-wrap gap-2">
            <Select aria-label="Участник" value={person} onChange={(e) => setPerson(e.target.value)} className="flex-1 basis-52">
              <option value="">Выберите человека</option>
              <optgroup label="В игре">{options(f.players.filter((p) => p.assigned))}</optgroup>
              <optgroup label="Не в игре">{options(f.players.filter((p) => !p.assigned))}</optgroup>
            </Select>
            {chosen?.assigned && (
              <Btn
                kind="danger"
                onClick={async () => {
                  if (!(await confirmAction(`Вывести из игры: ${chosen.fullName}? Тот, кто готовил ему подарок, получит другого человека.`))) return;
                  if (await act({ action: "withdraw", participantId: chosen.id }, "Человек выведен. Сообщите участникам, что результат мог измениться.")) setPerson("");
                }}
              >
                Вывести из игры
              </Btn>
            )}
            {chosen && !chosen.assigned && (
              <Btn
                kind="main"
                onClick={() =>
                  run(async () => {
                    const body = { action: "add_late", participantId: chosen.id };
                    try {
                      await api("friend", "POST", body);
                    } catch (e) {
                      if (!(e instanceof ApiError) || e.code !== "all_viewed") throw e;
                      if (!(await confirmAction("Все уже открыли своих получателей. Добавить человека, изменив результат одного из них?"))) throw new Error("Не добавлен.");
                      await api("friend", "POST", { ...body, force: true });
                    }
                    setPerson("");
                    refresh();
                  }, `${chosen.fullName} теперь в игре`)
                }
              >
                Добавить в игру
              </Btn>
            )}
          </div>
        </Card>
      )}

      {!published && (
        <Card title="Проверить на администраторе" hint="Здесь только администраторы. Подарок увидит один проверяющий, с пометкой «Проверка». Гости и настоящая жеребьёвка не затронуты.">
          {f.trial ? (
            <>
              <p className="mb-3 text-[14px] leading-relaxed">
                {f.trial.giver} → {f.trial.receiver}
                <span className="block text-soft">
                  {f.trial.viewed ? "Подарок открыт, всё работает." : "Подарок ждёт в приложении, вкладка «Тайный друг»."}
                </span>
              </p>
              <Btn onClick={() => act({ action: "trial_end" }, "Проба закончена")}>Закончить пробу</Btn>
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Select aria-label="Кто проверяет" value={testerId} onChange={(e) => setTester(e.target.value)} className="flex-1 basis-44">
                {f.admins.filter((p) => p.entered).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id === f.me ? `${p.name} (вы)` : p.name}
                  </option>
                ))}
              </Select>
              <Select aria-label="Кто ему попадётся" value={shown} onChange={(e) => setShown(e.target.value)} className="flex-1 basis-44">
                <option value="">Кто ему попадётся</option>
                {f.admins.filter((p) => p.id !== testerId).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
              <Btn disabled={!shown || testerId === shown} onClick={() => act({ action: "trial", giver: testerId, receiver: shown }, "Проба запущена")}>
                Запустить пробу
              </Btn>
            </div>
          )}
        </Card>
      )}

      {!published && (
        <Card title="Кто не должен попасться друг другу" hint="Например, супруги или братья и сёстры. Запрет действует в обе стороны.">
          <div className="flex flex-wrap gap-2">
            <Select aria-label="Первый человек" value={a} onChange={(e) => setA(e.target.value)} className="flex-1 basis-44">
              <option value="">Первый человек</option>
              {options()}
            </Select>
            <Select aria-label="Второй человек" value={b} onChange={(e) => setB(e.target.value)} className="flex-1 basis-44">
              <option value="">Второй человек</option>
              {options()}
            </Select>
            <Btn
              disabled={!a || !b}
              onClick={async () => {
                if (await act({ action: "exclude", a: Number(a), b: Number(b) }, "Запрет добавлен")) {
                  setA("");
                  setB("");
                }
              }}
            >
              Добавить запрет
            </Btn>
          </div>
          <ul className="mt-2 divide-y divide-line text-[14px]">
            {f.exclusions.map((x) => (
              <li key={x.id} className="flex items-center gap-3 py-2">
                <span className="mr-auto">
                  {x.giver} не дарит {x.receiver}
                </span>
                <Btn onClick={() => act({ action: "unexclude", id: x.id }, "Запрет снят")}>Снять</Btn>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {f.status !== "DRAFT" && (
        <Card title="Все пары" hint="Видят администраторы с полным доступом. Каждый просмотр записывается в журнал.">
          <div className="flex flex-wrap gap-2">
            <Btn
              onClick={async () => {
                if (pairs) return setPairs(null);
                if (await confirmAction("Показать, кто кому дарит? Просмотр попадёт в журнал.")) run(async () => setPairs(await api("friend/pairs", "POST")), "");
              }}
            >
              {pairs ? "Скрыть" : "Показать пары"}
            </Btn>
            {overview.role === "SUPERADMIN" && !inTelegram() && (
              <Btn
                onClick={async () => {
                  if (await confirmAction("Скачать файл со всеми парами? Выгрузка попадёт в журнал.")) run(() => download("friend/export"), "Файл скачан");
                }}
              >
                Скачать Excel
              </Btn>
            )}
          </div>
          {pairs && (
            <ul className="mt-3 max-h-96 divide-y divide-line overflow-auto text-[14px]">
              {pairs.map((p) => (
                <li key={p.giver} className="flex flex-wrap justify-between gap-x-3 py-2">
                  <span>
                    {p.giver} → {p.receiver}
                  </span>
                  {published && !p.opened && <span className="text-gold-light">ещё не открыл(а)</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Card title="История">
        {!f.history.length && <Empty>Действий ещё не было</Empty>}
        <ul className="divide-y divide-line text-[14px]">
          {f.history.map((h, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-x-4 py-2">
              <span>{HISTORY[h.action] ?? h.action}</span>
              <span className="tabular-nums text-soft">
                {formatEventTime(h.at)} · админ {h.adminId}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
