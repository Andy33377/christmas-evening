import type { ExportKind } from "@/lib/validation";
import { api, inTelegram } from "../api";
import { Btn, btnClass, Card, useAdmin } from "../kit";

const FILES: { title: string; text: string; files: { kind: ExportKind; label: string }[] }[] = [
  { title: "Регистрация на входе", text: "Все по алфавиту с местом и клеткой для отметки", files: [{ kind: "entrance_pdf", label: "PDF" }] },
  { title: "Рассадка по столам", text: "Кто за каким столом сидит", files: [{ kind: "tables_pdf", label: "PDF" }] },
  { title: "Схема зала", text: "План на одном листе: занятые места закрашены", files: [{ kind: "scheme_pdf", label: "PDF" }] },
  { title: "Рассадка списком", text: "Имя, стол, место и время брони", files: [{ kind: "seating_xlsx", label: "Excel" }, { kind: "seating_pdf", label: "PDF" }] },
  { title: "Список гостей", text: "Контакты и статусы. Содержит личные данные", files: [{ kind: "guests_xlsx", label: "Excel" }] },
];

export function ExportSection() {
  const { run } = useAdmin();
  return (
    <Card title="Экспорт" hint={inTelegram() ? "Файл придёт вам в чат с ботом." : "Пары Тайного друга сюда не входят: они выгружаются отдельно в своём разделе."}>
      <ul className="divide-y divide-line">
        {FILES.map((f) => (
          <li key={f.title} className="flex flex-wrap items-center gap-2 py-3">
            <div className="mr-auto min-w-0">
              <p className="text-[15px] font-medium">{f.title}</p>
              <p className="text-[13px] text-soft">{f.text}</p>
            </div>
            {f.files.map(({ kind, label }) =>
              inTelegram() ? (
                <Btn key={kind} aria-label={`${f.title}, ${label}`} onClick={() => run(() => api("export/send", "POST", { kind }), "Файл отправлен вам в чат с ботом")}>
                  {label}
                </Btn>
              ) : (
                <a key={kind} aria-label={`${f.title}, ${label}`} href={`/api/admin/export?kind=${kind}`} download className={btnClass()}>
                  {label}
                </a>
              ),
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
