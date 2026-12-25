import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Clock, UserRound, Users } from "lucide-react";
import { Legend, SeatMap, type SeatVisual } from "@/components/seat-map";
import { STATE_LABEL } from "@/components/ui";
import type { BookingState } from "@/generated/prisma/enums";
import type { Participant } from "@/lib/booking/admin";
import { seatFigures } from "@/lib/figure";
import { SEATS } from "@/lib/hall-layout";
import { eventLocalToIso, formatEventTime, openingLabel } from "@/lib/time";
import { confirmAction } from "@/lib/telegram/webapp-client";
import { api } from "../api";
import { Btn, Card, Field, Group, Input, Line, Segmented, Stats, Switch, useAdmin } from "../kit";

const Hall3D = dynamic(() => import("@/components/hall-3d"), { ssr: false });

const label = (seatId: string) => {
  const s = SEATS.find((x) => x.id === seatId);
  return s ? `стол ${s.tableNumber}, место ${s.seatNumber}` : seatId;
};

/** «Стол 3: 1, 2, 5; стол 4: 7» */
const places = (ids: string[]) => {
  const by = new Map<number, number[]>();
  for (const s of SEATS) if (ids.includes(s.id)) by.set(s.tableNumber, [...(by.get(s.tableNumber) ?? []), s.seatNumber]);
  return [...by].map(([t, n]) => `Стол ${t}: ${n.sort((a, b) => a - b).join(", ")}`).join("; ");
};

export function StateSwitch() {
  const { overview, run } = useAdmin();
  return (
    <Segmented
      label="Состояние рассадки"
      value={overview.state}
      options={(["WAITING", "OPEN", "CLOSED"] as const).map((id) => ({ id, label: STATE_LABEL[id] }))}
      onChange={async (state: BookingState) => {
        if (await confirmAction(`Перевести бронирование в состояние «${STATE_LABEL[state]}»?`)) run(() => api("state", "POST", { state }), `Состояние: ${STATE_LABEL[state]}`);
      }}
    />
  );
}

/** Кто может занять место: участники закрытого канала или все, кто открыл приложение. */
export function OpenToAllLine() {
  const { overview, run } = useAdmin();
  const label = "Место может занять любой";
  return (
    <Line Icon={Users} title={label} text={overview.openToAll ? "Все, кто открыл приложение" : overview.channel ? "Сейчас только участники закрытого канала" : "Закрытый канал не подключён: сейчас занять место не может никто"}>
      <Switch
        label={label}
        on={overview.openToAll}
        onChange={async (on) => {
          if (!on || (await confirmAction("Разрешить занимать места всем, кто открыл приложение?"))) run(() => api("state", "PATCH", { openToAll: on }), on ? "Место может занять любой" : "Места занимают только участники канала");
        }}
      />
    </Line>
  );
}

/** Видят ли гости, кто занял место. Подпись резерва видна всегда. */
export function NamesLine() {
  const { overview, run } = useAdmin();
  return (
    <Line Icon={UserRound} title="Имена на местах" text={overview.showNames ? "Гости видят, кто занял место, и могут ему написать" : "Сейчас гости не видят, кто занял место"}>
      <Switch label="Имена на местах" on={overview.showNames} onChange={(on) => run(() => api("state", "PATCH", { showNames: on }), on ? "Имена видны участникам" : "Имена скрыты")} />
    </Line>
  );
}

/** Рассадка откроется сама в назначенное время. Показываем, пока она ждёт открытия. */
function OpeningTime() {
  const { overview, run } = useAdmin();
  const [at, setAt] = useState("2026-12-25T17:00");
  if (overview.state !== "WAITING") return null;
  const save = (opensAt: string | null, ok: string) => run(() => api("state", "PATCH", { opensAt }), ok);
  return overview.opensAt ? (
    <Line Icon={Clock} title="Откроется сама" text={openingLabel(overview.opensAt)}>
      <Btn onClick={() => save(null, "Автоматическое открытие отменено")}>Отменить</Btn>
    </Line>
  ) : (
    <div className="space-y-2 px-4 py-3">
      <Field label="Открыть автоматически (время Кишинёва)">
        <Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
      </Field>
      <Btn
        onClick={() => {
          const iso = eventLocalToIso(at);
          if (iso) save(iso, `Рассадка откроется: ${openingLabel(iso)}`);
        }}
      >
        Назначить
      </Btn>
    </div>
  );
}

/** Резерв всего стола одним нажатием: например, для команды. Занятые места остаются за людьми. */
function TableReserve({ table, seats, note, setNote, showNote }: { table: number; seats: { id: string; status: string }[]; note: string; setNote: (v: string) => void; showNote: boolean }) {
  const { run } = useAdmin();
  const mine = SEATS.filter((s) => s.tableNumber === table).map((s) => seats.find((x) => x.id === s.id)?.status);
  const free = mine.filter((s) => s === "free").length;
  const reserved = mine.filter((s) => s === "reserved").length;
  if (!free && !reserved) return null;
  return (
    <div className="mt-4 border-t border-line pt-4">
      <p className="mb-2 text-sm text-soft">
        Весь стол {table}: свободно {free}, в резерве {reserved}, занято {mine.length - free - reserved}
      </p>
      {showNote && free > 0 && <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder="Для кого: имя и фамилия" className="mb-2" />}
      <div className="flex flex-wrap gap-2">
        {free > 0 && (
          <Btn
            onClick={async () => {
              if (await confirmAction(`Зарезервировать все свободные места стола ${table} (${free})?`))
                run(() => api(`tables/${table}`, "POST", { note }), (r: { reserved: number; taken: number }) => `Стол ${table}: в резерве ${r.reserved}${r.taken ? `, занятые места (${r.taken}) остались за людьми` : ""}`);
            }}
          >
            Зарезервировать весь стол
          </Btn>
        )}
        {reserved > 0 && (
          <Btn
            onClick={async () => {
              if (await confirmAction(`Снять резерв со всего стола ${table}?`)) run(() => api(`tables/${table}`, "DELETE"), `Резерв со стола ${table} снят`);
            }}
          >
            Снять резерв со стола
          </Btn>
        )}
      </div>
    </div>
  );
}

export function SeatingSection() {
  const { overview: data, run } = useAdmin();
  const [mode, setMode] = useState<"2d" | "3d">("2d");
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<Participant[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [moving, setMoving] = useState<Participant | null>(null);
  const [note, setNote] = useState("");
  const [multi, setMulti] = useState<Set<string> | null>(null); // выбор нескольких мест разом

  // список перезагружаем при изменении броней
  const takenKey = data.seats.filter((s) => s.status === "taken").map((s) => `${s.id}:${s.bookingId}`).join(",");
  useEffect(() => {
    api<Participant[]>("participants").then(setPeople).catch(() => {});
  }, [takenKey]);

  const words = query.toLowerCase().trim().split(/\s+/);
  const shown = people.filter((p) => words.every((w) => `${p.firstName} ${p.lastName}`.toLowerCase().includes(w)));
  const seat = selected ? data.seats.find((s) => s.id === selected) : null;
  const geo = selected ? SEATS.find((s) => s.id === selected) : null;
  const person = selected ? people.find((p) => p.seatId === selected) : undefined;

  const statuses = useMemo(() => {
    const m: Record<string, SeatVisual> = {};
    data.seats.forEach((s) => (m[s.id] = s.status));
    if (moving) m[moving.seatId] = "mine";
    if (selected && !moving) m[selected] = "selected";
    multi?.forEach((id) => (m[id] = "selected"));
    return m;
  }, [data, selected, moving, multi]);
  const figures = useMemo(() => seatFigures(data.seats), [data]);
  const picked = (status: string) => data.seats.filter((s) => multi?.has(s.id) && s.status === status).map((s) => s.id);
  const reserveMany = async (seatIds: string[], reserved: boolean) => {
    const ok = await run(
      () => api("seats", "POST", { seatIds, reserved, note }),
      (r: { changed: number; taken: number }) => `${reserved ? "Занято мест" : "Освобождено мест"}: ${r.changed}${r.taken ? `, пропущено: ${r.taken}` : ""}`,
    );
    if (!ok) return;
    setMulti(null);
    setNote("");
  };
  const titles = useMemo(() => Object.fromEntries(data.seats.flatMap((s) => (s.name ? [[s.id, s.name]] : s.note ? [[s.id, `Резерв: ${s.note}`]] : []))), [data]);

  const reserves = useMemo(() => {
    const by = new Map<string, string[]>();
    for (const s of data.seats) if (s.status === "reserved") by.set(s.note ?? "", [...(by.get(s.note ?? "") ?? []), s.id]);
    return [...by].sort(([a], [b]) => Number(!a) - Number(!b) || a.localeCompare(b, "ru"));
  }, [data]);

  const onSeatTap = (id: string) => {
    if (multi) {
      const status = data.seats.find((x) => x.id === id)?.status;
      if (status === "taken") return void run(() => Promise.reject(new Error("Это место занял гость. Выберите другое.")), "");
      const next = new Set(multi);
      if (!next.delete(id)) next.add(id);
      return setMulti(next);
    }
    if (moving) {
      const m = moving;
      if (data.seats.find((x) => x.id === id)?.status !== "free") return void run(() => Promise.reject(new Error("Выберите свободное место.")), "");
      setMoving(null);
      setSelected(id);
      return void run(() => api(`bookings/${m.bookingId}`, "PATCH", { seatId: id }), `${m.firstName} ${m.lastName} → ${label(id)}`);
    }
    setNote("");
    setSelected(selected === id ? null : id);
  };

  return (
    <>
      <Stats
        items={[
          { label: "Всего", value: data.counts.total },
          { label: "Занято", value: data.counts.taken },
          { label: "Свободно", value: data.counts.free },
          { label: "Резерв", value: data.counts.reserved },
        ]}
      />
      <StateSwitch />
      <Group>
        <OpeningTime />
        <OpenToAllLine />
        <NamesLine />
      </Group>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="space-y-2 xl:sticky xl:top-20 xl:self-start">
          <div className="relative h-[58vh] min-h-[380px] overflow-hidden rounded-[26px] bg-night-2">
            <div className="absolute bottom-3 left-3 z-10 w-28 rounded-full bg-raised">
              <Segmented label="Режим схемы" value={mode} options={[{ id: "2d", label: "2D" }, { id: "3d", label: "3D" }]} onChange={setMode} />
            </div>
            {mode === "2d" ? (
              <SeatMap statuses={statuses} onSeatTap={onSeatTap} titles={titles} focusSeatId={selected} dock />
            ) : (
              <Hall3D statuses={statuses} figures={figures} onSeatTap={onSeatTap} resetKey={0} active forced onFail={() => setMode("2d")} />
            )}
          </div>
          <Legend admin />
        </div>

        <div className="space-y-4">
          <Card>
            {multi ? (
              <>
                <p className="font-semibold">Выбрано мест: {multi.size}</p>
                <p className="mb-3 mt-1 text-sm text-soft">Нажимайте на стулья на схеме. Ещё одно нажатие снимает выбор.</p>
                {multi.size > 0 && <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder="Для кого: имя и фамилия" className="mb-2" />}
                <div className="flex flex-wrap gap-2">
                  {picked("free").length > 0 && (
                    <Btn kind="main" onClick={() => reserveMany(picked("free"), true)}>
                      Занять места ({picked("free").length})
                    </Btn>
                  )}
                  {picked("reserved").length > 0 && note.trim() && <Btn onClick={() => reserveMany(picked("reserved"), true)}>Подписать резерв ({picked("reserved").length})</Btn>}
                  {picked("reserved").length > 0 && <Btn onClick={() => reserveMany(picked("reserved"), false)}>Снять резерв ({picked("reserved").length})</Btn>}
                  <Btn onClick={() => setMulti(null)}>Отмена</Btn>
                </div>
              </>
            ) : moving ? (
              <>
                <p className="text-sm text-soft">Перенос</p>
                <p className="font-semibold">
                  {moving.firstName} {moving.lastName} · {label(moving.seatId)}
                </p>
                <p className="mb-3 mt-1 text-sm text-soft">Нажмите на свободное место на схеме.</p>
                <Btn onClick={() => setMoving(null)}>Отмена</Btn>
              </>
            ) : seat && geo ? (
              <>
                <p className="text-sm text-soft">
                  Стол {geo.tableNumber} · Место {geo.seatNumber}
                </p>
                {seat.status === "taken" && (
                  <>
                    <p className="text-lg font-semibold">{seat.name}</p>
                    {person && <p className="text-sm text-soft">Забронировано {formatEventTime(person.createdAt)}</p>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Btn kind="main" disabled={!person} onClick={() => person && setMoving(person)}>
                        Перенести
                      </Btn>
                      <Btn
                        kind="danger"
                        onClick={async () => {
                          if (await confirmAction(`Отменить бронь: ${seat.name}?`)) run(() => api(`bookings/${seat.bookingId}`, "DELETE"), "Бронь отменена");
                        }}
                      >
                        Отменить бронь
                      </Btn>
                    </div>
                  </>
                )}
                {seat.status === "free" && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder="Для кого: имя и фамилия" className="flex-1 basis-40" />
                    <Btn kind="main" onClick={() => run(() => api(`seats/${seat.id}`, "POST", { note }), "Место зарезервировано")}>
                      Зарезервировать
                    </Btn>
                  </div>
                )}
                {seat.status === "reserved" && (
                  <>
                    <p className="mb-3 font-semibold">Резерв{seat.note ? `: ${seat.note}` : ". Для кого, не указано"}</p>
                    <div className="mb-2 flex flex-wrap gap-2">
                      <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder={seat.note ? "Новая подпись" : "Для кого: имя и фамилия"} className="flex-1 basis-40" />
                      <Btn kind="main" disabled={!note.trim()} onClick={async () => (await run(() => api(`seats/${seat.id}`, "POST", { note }), "Подпись сохранена")) && setNote("")}>
                        Сохранить
                      </Btn>
                    </div>
                    <Btn onClick={() => run(() => api(`seats/${seat.id}`, "DELETE"), "Резерв снят")}>Снять резерв</Btn>
                  </>
                )}
                <TableReserve table={geo.tableNumber} seats={data.seats} note={note} setNote={setNote} showNote={seat.status === "taken"} />
              </>
            ) : (
              <>
                <p className="mb-3 text-sm text-soft">Выберите место на схеме или человека в списке. Можно занять сразу несколько мест, например для семьи или команды.</p>
                <Btn
                  onClick={() => {
                    setNote("");
                    setMulti(new Set());
                  }}
                >
                  Занять несколько мест
                </Btn>
              </>
            )}
          </Card>

          {reserves.length > 0 && (
            <Card title="Зарезервировали" hint="Подпись видят все гости, когда нажимают на место. Нажмите на строку, чтобы изменить.">
              <ul className="max-h-[40vh] divide-y divide-line overflow-auto text-sm">
                {reserves.map(([who, ids]) => (
                  <li key={who}>
                    <button
                      type="button"
                      className="w-full py-2.5 text-left hover:bg-ivory/5"
                      onClick={() => {
                        setMoving(null);
                        setSelected(null);
                        setNote(who);
                        setMulti(new Set(ids));
                      }}
                    >
                      <span className={`block wrap-anywhere ${who ? "font-medium" : "text-soft"}`}>{who || "Без подписи"}</span>
                      <span className="block text-[13px] text-soft">{places(ids)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title="Забронировали">
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск по имени и фамилии" className="mb-2" />
            <div className="max-h-[50vh] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface text-left text-soft">
                  <tr>
                    {["Имя и фамилия", "Стол", "Место", ""].map((h) => (
                      <th key={h} className="py-2 pr-2 font-normal">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((p) => (
                    <tr
                      key={p.bookingId}
                      onClick={() => {
                        setMoving(null);
                        setMulti(null);
                        setSelected(p.seatId);
                      }}
                      className={`cursor-pointer border-t border-line hover:bg-ivory/5 ${selected === p.seatId ? "bg-gold/10" : ""}`}
                    >
                      <td className="py-2.5 pr-2">
                        {p.firstName} {p.lastName}
                      </td>
                      <td className="pr-2 tabular-nums">{p.tableNumber}</td>
                      <td className="pr-2 tabular-nums">{p.seatNumber}</td>
                      <td className="py-1.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <Btn
                          kind="danger"
                          className="h-9! px-3.5! text-[14px]!"
                          aria-label={`Освободить ${label(p.seatId)}`}
                          onClick={async () => {
                            if (!(await confirmAction(`Освободить место? ${p.firstName} ${p.lastName}, ${label(p.seatId)}. Бронь будет отменена.`))) return;
                            setMoving(null);
                            run(() => api(`bookings/${p.bookingId}`, "DELETE"), `Освобождено: ${label(p.seatId)}`);
                          }}
                        >
                          Освободить
                        </Btn>
                      </td>
                    </tr>
                  ))}
                  {!shown.length && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-soft">
                        {query ? "Никого не нашли" : "Пока нет бронирований"}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {data.counts.taken > 0 && (
              <div className="mt-4 border-t border-line pt-4">
                <p className="mb-3 text-sm text-soft">Резервы останутся. Вернуть брони будет нельзя, поэтому сначала скачайте «Рассадку списком» в разделе «Экспорт».</p>
                <Btn
                  kind="danger"
                  onClick={async () => {
                    const open = data.state === "OPEN" ? " Рассадка открыта: места сразу смогут занять снова." : "";
                    if (!(await confirmAction(`Освободить все занятые места (${data.counts.taken})? Все брони будут отменены.${open}`))) return;
                    setMoving(null);
                    setSelected(null);
                    run(() => api("bookings", "DELETE"), (r: { cancelled: number }) => `Освобождено мест: ${r.cancelled}`);
                  }}
                >
                  Освободить все места
                </Btn>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
