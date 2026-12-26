import { useState } from "react";
import { ChevronRight, Star } from "lucide-react";
import { StatusBadge } from "@/components/ui";
import type { AdminNpc } from "@/lib/game/npc-service";
import type { AdminPlayer } from "@/lib/game/service";
import { confirmAction } from "@/lib/telegram/webapp-client";
import { api } from "../api";
import { Btn, Card, Empty, Input, Loading, Sheet, Stats, useAdmin, useData } from "../kit";

const REWARDS = [25, 50, 100];
const plain = (s: string) => s.toLowerCase().replaceAll("ё", "е").replace("@", "");

/** Игроки зала: кто под каким ником, уровень; наградить, сбросить ник, закрыть вход */
export function GameSection() {
  const { run } = useAdmin();
  const { data, offline, refresh } = useData<AdminPlayer[]>("players");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  if (!data) return <Loading offline={offline} />;

  const shown = data.filter((p) => plain(`${p.nick} ${p.name ?? ""} ${p.username ?? ""}`).includes(plain(query.trim())));
  const here = data.filter((p) => p.here);
  const open = data.find((p) => p.id === openId);
  const act = async (body: object, ok: string) => {
    await run(() => api(`players/${openId}`, "POST", body), ok);
    refresh();
  };

  return (
    <>
      <Stats
        items={[
          { label: "Сейчас в зале", value: here.length },
          { label: "Игроков", value: data.length },
          { label: "Закрыт вход", value: data.filter((p) => p.blocked).length },
        ]}
      />
      <Card title="Сейчас в зале" hint="Обновляется само. Кто закрыл приложение, пропадает из списка через две-три минуты.">
        {!here.length && <Empty>Сейчас в зале никого нет.</Empty>}
        <ul aria-label="Сейчас в зале" className="divide-y divide-line">
          {here.map((p) => (
            <li key={p.id}>
              <button type="button" aria-haspopup="dialog" onClick={() => setOpenId(p.id)} className="flex min-h-12 w-full items-center gap-3 py-2 text-left">
                <span className="mr-auto min-w-0">
                  <span className="block truncate text-[16px] font-medium">{p.nick}</span>
                  <span className="block truncate text-[13px] text-soft">{who(p)}</span>
                </span>
                <ChevronRight size={17} aria-hidden className="shrink-0 text-muted" />
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <NpcCard />
      <Card title="Игроки" hint="Человек появляется здесь, когда впервые входит в зал через меню.">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск: ник, имя, username" aria-label="Поиск игроков" />
        {!shown.length && <Empty>{data.length ? "Никого не нашли" : "Пока никто не заходил."}</Empty>}
        <ol className="mt-2 divide-y divide-line">
          {shown.map((p) => (
            <li key={p.id}>
              <button type="button" aria-haspopup="dialog" onClick={() => setOpenId(p.id)} className="flex w-full items-center gap-3 py-2.5 text-left">
                <span className="w-7 shrink-0 text-center text-[15px] tabular-nums text-soft">{data.indexOf(p) + 1}</span>
                <span className="mr-auto min-w-0">
                  <span className="block truncate text-[16px] font-medium">{p.nick}</span>
                  <span className="block truncate text-[13px] text-soft">{who(p)}</span>
                </span>
                {p.blocked ? (
                  <StatusBadge tone="bad">Вход закрыт</StatusBadge>
                ) : (
                  <span className="shrink-0 text-right text-[13px] tabular-nums text-soft">
                    <span className="block text-[15px] text-ivory">{p.xp}</span>уровень {p.level}
                  </span>
                )}
                <ChevronRight size={17} aria-hidden className="shrink-0 text-muted" />
              </button>
            </li>
          ))}
        </ol>
      </Card>
      {open && (
        <Sheet title={open.nick} onClose={() => setOpenId(null)}>
          <p className="text-[14px] text-soft">
            {who(open)} · уровень {open.level} · опыт {open.xp}
          </p>
          <div>
            <h3 className="mb-2 text-[15px] font-semibold">Наградить опытом</h3>
            <div className="flex flex-wrap gap-2">
              {REWARDS.map((xp) => (
                <Btn key={xp} aria-label={`Наградить: ${xp} опыта`} onClick={() => act({ action: "reward", xp }, `${open.nick}: +${xp} опыта`)}>
                  <Star size={16} aria-hidden /> {xp}
                </Btn>
              ))}
            </div>
          </div>
          <div>
            <h3 className="mb-1 text-[15px] font-semibold">Плохой ник или поведение</h3>
            <p className="mb-3 text-pretty text-[13px] leading-snug text-soft">Новый ник будет «Гость», человек сможет выбрать другой. Без входа в зал рассадка и Тайный друг работают как раньше.</p>
            <div className="flex flex-wrap gap-2">
              <Btn
                onClick={async () => {
                  if (await confirmAction(`Сбросить ник «${open.nick}»?`)) act({ action: "rename" }, "Ник сброшен");
                }}
              >
                Сбросить ник
              </Btn>
              <Btn
                kind={open.blocked ? "main" : "danger"}
                onClick={async () => {
                  if (open.blocked || (await confirmAction(`Закрыть вход в зал для «${open.nick}»?`))) act({ action: "block", on: !open.blocked }, open.blocked ? "Вход открыт" : "Вход закрыт");
                }}
              >
                {open.blocked ? "Открыть вход" : "Закрыть вход"}
              </Btn>
            </div>
          </div>
        </Sheet>
      )}
    </>
  );
}

const who = (p: AdminPlayer) => [p.name, p.username && `@${p.username}`].filter(Boolean).join(" · ") || "имя неизвестно";

/** Персонажи зала: за любого может играть живой человек, его находят по username */
function NpcCard() {
  const { run } = useAdmin();
  const { data, offline, refresh } = useData<AdminNpc[]>("npcs");
  const [openId, setOpenId] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  if (!data) return <Loading offline={offline} />;

  const open = data.find((n) => n.id === openId);
  const cast = async (username: string | null, ok: string) => {
    await run(async () => {
      await api("npcs", "POST", { npc: openId, username });
      setOpenId(null);
    }, ok);
    refresh();
  };

  return (
    <Card title="Персонажи" hint="Выдайте персонажа живому человеку по его @username. Он войдёт в зал в этом образе, а сам персонаж пропадёт, пока человек в зале.">
      <ul aria-label="Персонажи" className="divide-y divide-line">
        {data.map((n) => (
          <li key={n.id}>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => {
                setTyped(n.username ?? "");
                setOpenId(n.id);
              }}
              className="flex min-h-12 w-full items-center gap-3 py-2 text-left"
            >
              <span className="mr-auto min-w-0">
                <span className="block truncate text-[16px] font-medium">{n.name}</span>
                <span className="block truncate text-[13px] text-soft">{n.username ? [`@${n.username}`, n.person].filter(Boolean).join(" · ") : n.where}</span>
              </span>
              <StatusBadge tone={n.username ? "good" : "neutral"}>{n.username ? "Играет человек" : "Играет сам"}</StatusBadge>
              <ChevronRight size={17} aria-hidden className="shrink-0 text-muted" />
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <Sheet title={open.name} onClose={() => setOpenId(null)}>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void cast(typed.trim(), `${open.name}: теперь играет @${typed.trim().replace("@", "")}`);
            }}
          >
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="@username" aria-label="Username человека" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
            {open.username && !open.person && <p className="text-[13px] leading-snug text-soft">Человек с таким username ещё не открывал приложение. Проверьте, нет ли ошибки.</p>}
            <p className="text-pretty text-[13px] leading-snug text-soft">Если человек уже в зале, пусть выйдет и войдёт снова. У одного человека может быть один персонаж.</p>
            <div className="flex flex-wrap gap-2">
              <Btn kind="main" type="submit" disabled={!typed.trim()}>
                Выдать
              </Btn>
              {open.username && (
                <Btn kind="danger" onClick={() => cast(null, `${open.name} снова играет сам`)}>
                  Забрать
                </Btn>
              )}
            </div>
          </form>
        </Sheet>
      )}
    </Card>
  );
}
