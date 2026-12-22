import { useState } from "react";
import { ChartPie, Clock, Copy, ShieldCheck, Star, UserPlus, X } from "lucide-react";
import type { AccessState, GrantRole } from "@/lib/access";
import { api } from "../api";
import { Btn, Field, Group, Line, Segmented, Sheet, Textarea, useAdmin, useData } from "../kit";

const ROLE = { SUPERADMIN: "Главный", ADMIN: "Полный доступ", VIEWER: "Только аналитика" };
const ICON = { SUPERADMIN: Star, ADMIN: ShieldCheck, VIEWER: ChartPie };
const BOT = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
const LINK = `https://t.me/${BOT}/seats?startapp=admin`;

/** Кто входит в админку. Виден только главному администратору. */
export function AccessGroup() {
  const { run } = useAdmin();
  const { data, refresh } = useData<AccessState>("access");
  const [adding, setAdding] = useState(false);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    const done = await run(fn, ok);
    refresh();
    return done;
  };
  const revoke = (name: string, who: object) => confirm(`Убрать доступ: ${name}?`) && act(() => api("access", "DELETE", who), "Доступ убран");
  const remove = (name: string, who: object) => (
    <button type="button" aria-label={`Убрать доступ: ${name}`} onClick={() => revoke(name, who)} className="press -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-soft">
      <X size={18} aria-hidden />
    </button>
  );
  return (
    <>
      <Group title="Доступ в админку" hint="Полный доступ — все разделы и настройки. Только аналитика — общие цифры без имён и контактов. Пары Тайного друга и этот список видит только главный.">
        {data?.admins.map((a) => {
          const name = a.username ? `@${a.username}` : `ID ${a.id}`;
          return (
            <Line key={a.id} Icon={ICON[a.role]} title={name} text={ROLE[a.role]}>
              {a.role !== "SUPERADMIN" && remove(name, { id: a.id })}
            </Line>
          );
        })}
        {data?.invites.map((i) => (
          <Line key={i.username} Icon={Clock} title={`@${i.username}`} text={`${ROLE[i.role]}. Ещё не заходил(а)`}>
            {remove(`@${i.username}`, { username: i.username })}
          </Line>
        ))}
        <Line Icon={UserPlus} tone="gold" title="Добавить людей" chevron onClick={() => setAdding(true)} />
        <Line Icon={Copy} title="Скопировать ссылку для входа" text="Отправьте её тем, кому дали доступ" onClick={() => run(() => navigator.clipboard.writeText(LINK), "Ссылка скопирована")} />
      </Group>
      {adding && (
        <Sheet title="Добавить людей" onClose={() => setAdding(false)}>
          <AddForm onAdd={(usernames, role) => act(() => api("access", "POST", { usernames, role }), "Доступ выдан. Отправьте людям ссылку для входа")} onDone={() => setAdding(false)} />
        </Sheet>
      )}
    </>
  );
}

function AddForm({ onAdd, onDone }: { onAdd: (usernames: string[], role: GrantRole) => Promise<boolean>; onDone: () => void }) {
  const [text, setText] = useState("");
  const [role, setRole] = useState<GrantRole>("VIEWER");
  const names = text.split(/[\s,;]+/).filter(Boolean);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await onAdd(names, role)) onDone();
      }}
    >
      <Field label="Username в Telegram, можно сразу несколько">
        <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="@username @username" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      </Field>
      <div className="flex">
        <Segmented label="Уровень доступа" value={role} onChange={setRole} options={[{ id: "VIEWER", label: "Только аналитика" }, { id: "ADMIN", label: "Полный доступ" }]} />
      </div>
      <Btn kind="main" type="submit" disabled={!names.length} className="w-full">
        Выдать доступ
      </Btn>
    </form>
  );
}
