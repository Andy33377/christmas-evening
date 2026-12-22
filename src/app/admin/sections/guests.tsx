import { useMemo, useState } from "react";
import { ChevronRight, Upload, UserPlus } from "lucide-react";
import { StatusBadge, type Tone } from "@/components/ui";
import type { Guest, ImportRow } from "@/lib/guests/service";
import { confirmAction } from "@/lib/telegram/webapp-client";
import { api } from "../api";
import { Btn, Card, Empty, Field, Input, Loading, Select, Sheet, Textarea, useAdmin, useData } from "../kit";

export const REG: Record<Guest["registration"], [string, Tone]> = { CONFIRMED: ["Подтверждён", "good"], PENDING: ["Ожидает", "gold"], CANCELLED: ["Отменён", "bad"] };
const GAME: Record<Guest["game"], string> = { PARTICIPATING: "Участвует", PENDING: "Ожидает", DECLINED: "Не участвует" };
const LINK: Record<Guest["link"], [string, Tone]> = { LINKED: ["В приложении", "good"], VERIFICATION_REQUIRED: ["Подтвердить аккаунт", "gold"], UNLINKED: ["Не входил", "neutral"] };

const FILTERS: { id: string; label: string; test: (g: Guest) => boolean }[] = [
  { id: "all", label: "Все", test: () => true },
  { id: "review", label: "Проверить", test: (g) => !!g.reviewReason || g.link === "VERIFICATION_REQUIRED" },
  { id: "pending", label: "Ожидают", test: (g) => g.registration === "PENDING" },
  { id: "unlinked", label: "Не входили", test: (g) => g.link === "UNLINKED" },
  { id: "linked", label: "В приложении", test: (g) => g.link === "LINKED" },
  { id: "noseat", label: "Без места", test: (g) => g.registration === "CONFIRMED" && !g.seat },
  { id: "nogender", label: "Без отметки М/Ж", test: (g) => !g.gender && g.registration !== "CANCELLED" && g.game !== "DECLINED" },
  { id: "cancelled", label: "Отменены", test: (g) => g.registration === "CANCELLED" },
];
export const matches = (g: Guest, q: string) => {
  const text = `${g.fullName} ${g.username ?? ""} ${g.phone ?? ""}`.toLowerCase().replaceAll("ё", "е");
  return q.toLowerCase().replaceAll("ё", "е").replace("@", "").split(/\s+/).every((w) => text.includes(w));
};

export function GuestsSection() {
  const { run } = useAdmin();
  const { data, offline, refresh } = useData<Guest[]>("guests");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [panel, setPanel] = useState<"import" | "new" | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);

  const shown = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter)!;
    return (data ?? []).filter((g) => f.test(g) && matches(g, query.trim()));
  }, [data, filter, query]);
  if (!data) return <Loading offline={offline} />;

  const act = async (fn: () => Promise<unknown>, ok: string | ((r: never) => string)) => {
    const done = await run(fn, ok);
    refresh();
    return done;
  };
  const matching = data.filter((g) => g.link === "VERIFICATION_REQUIRED" && !g.reviewReason && g.username && g.username === g.telegramUsername).length;

  const opened = data.find((g) => g.id === openId);

  return (
    <>
      <div className="flex gap-2 sm:max-w-md">
        <Btn kind={data.length ? "plain" : "main"} className="flex-1 whitespace-nowrap px-3" onClick={() => setPanel("import")}>
          <Upload size={17} aria-hidden /> Импорт списка
        </Btn>
        <Btn className="flex-1" onClick={() => setPanel("new")}>
          <UserPlus size={17} aria-hidden /> Добавить
        </Btn>
      </div>

      {panel === "import" && <ImportPanel act={act} close={() => setPanel(null)} />}
      {panel === "new" && (
        <Sheet title="Новый участник" onClose={() => setPanel(null)}>
          <GuestForm
            submit="Добавить"
            onSubmit={async (v) => {
              if (await act(() => api("guests", "POST", v), "Участник добавлен")) setPanel(null);
            }}
          />
        </Sheet>
      )}
      {opened && <GuestSheet key={opened.id} g={opened} act={act} close={() => setOpenId(null)} />}

      {matching > 0 && (
        <Card title={`Аккаунты совпали со списком: ${matching}`} hint="Эти люди вошли с тем же username, что указан в вашем списке. После подтверждения они увидят свой результат Тайного друга.">
          <Btn kind="main" onClick={() => act(() => api("guests/confirm-links", "POST"), (r: { count: number }) => `Подтверждено: ${r.count}`)}>
            Подтвердить всех
          </Btn>
        </Card>
      )}

      <Card title="Список" action={<span className="text-[13px] tabular-nums text-soft">{shown.length} из {data.length}</span>}>
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск: имя, username, телефон" aria-label="Поиск участников" />
        <div className="-mx-4 my-3 flex gap-1.5 overflow-x-auto px-4 sm:-mx-5 sm:px-5 [scrollbar-width:none]">
          {FILTERS.map((f) => {
            const n = data.filter(f.test).length;
            return (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`h-9 shrink-0 rounded-full px-3 text-[13px] ${filter === f.id ? "bg-gold/90 font-medium text-night" : "bg-ivory/7 text-soft"}`}
              >
                {f.label} <span className="tabular-nums opacity-70">{n}</span>
              </button>
            );
          })}
        </div>
        {!shown.length && <Empty>{data.length ? "Никого не нашли" : "Список пуст. Начните с импорта."}</Empty>}
        <ul className="divide-y divide-line">
          {shown.map((g) => (
            <li key={g.id}>
              <button type="button" aria-haspopup="dialog" onClick={() => setOpenId(g.id)} className="flex w-full items-center gap-3 py-2.5 text-left">
                <Avatar name={g.fullName} />
                <span className="mr-auto min-w-0">
                  <span className="block truncate text-[16px] font-medium">{g.fullName}</span>
                  <span className="block truncate text-[13px] text-soft">
                    {[g.username && `@${g.username}`, g.phone && `+${g.phone}`, g.seat && `стол ${g.seat.tableNumber}, место ${g.seat.seatNumber}`].filter(Boolean).join(" · ") || "нет контакта"}
                  </span>
                </span>
                <MainBadge g={g} />
                <ChevronRight size={17} aria-hidden className="shrink-0 text-muted" />
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

type Act = (fn: () => Promise<unknown>, ok: string | ((r: never) => string)) => Promise<boolean>;

const Avatar = ({ name }: { name: string }) => (
  <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald text-[14px] font-semibold text-gold-light">
    {name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}
  </span>
);

/** Одна метка — самая важная; остальное видно внутри карточки. */
function MainBadge({ g }: { g: Guest }) {
  const [label, tone]: [string, Tone] = g.reviewReason ? ["Проверить", "bad"] : g.registration !== "CONFIRMED" ? REG[g.registration] : g.link === "VERIFICATION_REQUIRED" ? ["Аккаунт?", "gold"] : LINK[g.link];
  return <StatusBadge tone={tone}>{label}</StatusBadge>;
}

function GuestSheet({ g, act, close }: { g: Guest; act: Act; close: () => void }) {
  const [invite, setInvite] = useState<string | null>(null);
  const path = `guests/${g.id}`;
  return (
    <Sheet title={g.fullName} onClose={close}>
      <div className="flex flex-wrap gap-1.5">
        <StatusBadge tone={REG[g.registration][1]}>{REG[g.registration][0]}</StatusBadge>
        <StatusBadge tone={LINK[g.link][1]}>{LINK[g.link][0]}</StatusBadge>
        {g.seat && <StatusBadge tone="gold">{`Стол ${g.seat.tableNumber}, место ${g.seat.seatNumber}`}</StatusBadge>}
        {g.optedOut && <StatusBadge>Не писать</StatusBadge>}
      </div>
      {g.reviewReason && (
        <div className="flex flex-wrap items-center gap-3 text-[14px]">
          <p className="mr-auto text-gold-light">{g.reviewReason}</p>
          <Btn onClick={() => act(() => api(path, "PATCH", { reviewed: true }), "Отмечено как проверенное")}>Контакт верный</Btn>
        </div>
      )}
      {g.link !== "UNLINKED" && (
        <div className="flex flex-wrap items-center gap-2 text-[14px]">
          <p className="mr-auto">
            <span className="text-soft">Аккаунт Telegram: </span>
            {g.telegramName ?? "без имени"} {g.telegramUsername ? `@${g.telegramUsername}` : "(без username)"}
          </p>
          {g.link === "VERIFICATION_REQUIRED" && (
            <Btn
              kind="main"
              onClick={async () => {
                if (await confirmAction(`Подтвердить, что аккаунт «${g.telegramName ?? g.telegramUsername ?? "без имени"}» принадлежит участнику ${g.fullName}?`)) act(() => api(path, "POST", { action: "confirm_link" }), "Аккаунт подтверждён");
              }}
            >
              Это он или она
            </Btn>
          )}
          <Btn
            onClick={async () => {
              if (await confirmAction(`Отвязать аккаунт от участника ${g.fullName}? Для входа понадобится новая ссылка.`)) act(() => api(path, "POST", { action: "unlink" }), "Аккаунт отвязан");
            }}
          >
            Отвязать
          </Btn>
        </div>
      )}
      <GuestForm guest={g} submit="Сохранить" onSubmit={(v) => act(() => api(path, "PATCH", v), "Сохранено")} />
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
        {g.link !== "LINKED" && !g.optedOut && (
          <Btn onClick={() => act(async () => setInvite((await api<{ url: string }>(path, "POST", { action: "invite" })).url), "Личная ссылка создана. Отправьте её только этому человеку.")}>Личная ссылка</Btn>
        )}
        <Btn onClick={() => act(() => api(path, "PATCH", { optedOut: !g.optedOut }), g.optedOut ? "Сообщения снова разрешены" : "Больше не пишем этому человеку")}>{g.optedOut ? "Разрешить сообщения" : "Не писать"}</Btn>
        <Btn
          kind="danger"
          className="ml-auto"
          onClick={async () => {
            if (!(await confirmAction(`Удалить из списка: ${g.fullName}? Обычно достаточно отменить регистрацию.`))) return;
            if (await act(() => api(path, "DELETE"), "Участник удалён")) close();
          }}
        >
          Удалить
        </Btn>
      </div>
      {invite && (
        <div className="flex gap-2">
          <Input readOnly value={invite} aria-label="Личная ссылка" onFocus={(e) => e.target.select()} />
          <Btn onClick={() => act(() => navigator.clipboard.writeText(invite), "Ссылка скопирована")}>Копировать</Btn>
        </div>
      )}
    </Sheet>
  );
}

function GuestForm({ guest, submit, onSubmit }: { guest?: Guest; submit: string; onSubmit: (v: Record<string, unknown>) => void }) {
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(Object.fromEntries(new FormData(e.currentTarget)));
      }}
    >
      <Field label="Имя и фамилия">
        <Input name="fullName" required maxLength={100} defaultValue={guest?.fullName} />
      </Field>
      <Field label="Username в Telegram">
        <Input name="username" defaultValue={guest?.username ? `@${guest.username}` : ""} placeholder="@username" autoCapitalize="none" />
      </Field>
      <Field label="Телефон">
        <Input name="phone" type="tel" defaultValue={guest?.phone ? `+${guest.phone}` : ""} />
      </Field>
      <Field label="Парень или девушка">
        <Select name="gender" defaultValue={guest?.gender ?? ""}>
          <option value="">Не указано</option>
          <option value="MALE">Парень</option>
          <option value="FEMALE">Девушка</option>
        </Select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Регистрация">
          <Select name="registration" defaultValue={guest?.registration ?? "CONFIRMED"}>
            {Object.entries(REG).map(([k, [label]]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Тайный друг">
          <Select name="game" defaultValue={guest?.game ?? "PARTICIPATING"}>
            {Object.entries(GAME).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Btn type="submit" kind="main" className="justify-self-start">
        {submit}
      </Btn>
    </form>
  );
}

function ImportPanel({ act, close }: { act: Act; close: () => void }) {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const fresh = rows?.filter((r) => !r.duplicate) ?? [];
  const changed = rows?.filter((r) => r.change) ?? [];
  const confirmed = changed.filter((r) => r.change === "confirm").length;
  return (
    <Sheet title="Импорт списка" onClose={close}>
      <p className="text-pretty text-[14px] leading-relaxed text-soft">Одна строка — один человек: имя, @username или телефон. Пометка (м) или (ж) нужна для правила Тайного друга, её можно поставить и позже. Значок ⛔️ означает, что регистрация ещё не подтверждена. Если человек ждал, а в новом списке он уже без ⛔️, импорт его подтвердит. Повторный импорт не создаёт дублей.</p>
      <Textarea
        rows={8}
        value={text}
        aria-label="Список участников"
        placeholder={"Имя Фамилия (ж) @username\nИмя Фамилия +373 777 00 000 ⛔️"}
        onChange={(e) => {
          setText(e.target.value);
          setRows(null);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <label className="press inline-flex h-11 cursor-pointer items-center rounded-full bg-ivory/9 px-5 text-[15px] font-medium">
          Из файла CSV или Excel
          <input
            type="file"
            accept=".csv,.txt,.xlsx"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              const form = new FormData();
              form.set("file", file);
              act(async () => {
                setText((await api<{ text: string }>("guests/import", "POST", form)).text);
                setRows(null);
              }, "Файл прочитан. Проверьте список.");
            }}
          />
        </label>
        <Btn kind={rows ? "plain" : "main"} disabled={!text.trim()} onClick={() => act(async () => setRows((await api<{ rows: ImportRow[] }>("guests/import", "POST", { text })).rows), "")}>
          Проверить
        </Btn>
        {rows && (
          <Btn
            kind="main"
            disabled={!fresh.length && !changed.length}
            onClick={async () => {
              if (await act(() => api("guests/import", "POST", { text, commit: true }), (r: { created: number; confirmed: number; filled: number; duplicates: number }) => `Добавлено: ${r.created}, подтверждено: ${r.confirmed}, дополнено: ${r.filled}, без изменений: ${r.duplicates}`)) close();
            }}
          >
            Импортировать: {fresh.length + changed.length}
          </Btn>
        )}
      </div>
      {rows && (
        <>
          <p className="mt-4 text-[14px] text-soft">
            Новых {fresh.length}, из них ожидают {fresh.filter((r) => r.pending).length}, проверить {fresh.filter((r) => r.reviewReason).length}. Уже в базе {rows.length - fresh.length}: подтвердим {confirmed}, дополним {changed.length - confirmed}.
          </p>
          <ul className="mt-2 max-h-80 divide-y divide-line overflow-auto text-[14px]">
            {rows.map((r, i) => (
              <li key={i} className={`flex flex-wrap items-center gap-2 py-2 ${r.duplicate && !r.change ? "opacity-50" : ""}`}>
                <span className="mr-auto">
                  {r.fullName} <span className="text-soft">{r.username ? `@${r.username}` : r.phone ? `+${r.phone}` : ""}</span>
                </span>
                {r.change ? <StatusBadge tone="good">{r.change === "confirm" ? "Ждал, подтвердим" : "Дополним"}</StatusBadge> : r.duplicate ? <StatusBadge>Уже есть</StatusBadge> : <StatusBadge tone={r.pending ? "gold" : "good"}>{r.pending ? "Ожидает" : "Подтверждён"}</StatusBadge>}
                {r.reviewReason && <StatusBadge tone="bad">{r.reviewReason}</StatusBadge>}
              </li>
            ))}
          </ul>
        </>
      )}
    </Sheet>
  );
}
