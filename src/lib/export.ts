import path from "node:path";
import { readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { listParticipants, type Participant } from "@/lib/booking/admin";
import { prisma } from "@/lib/db";
import { listGuests, type Guest } from "@/lib/guests/service";
import { HALL, PILLARS, ROOMS, SEATS, SIZES, STAGE, TABLES } from "@/lib/hall-layout";
import { EVENT_CHECKIN_LABEL, EVENT_DATE_LABEL, EVENT_TIME_LABEL, formatEventTime } from "@/lib/time";
import type { ExportKind } from "@/lib/validation";

type Cell = string | number;
type Table = { title: string; columns: { header: string; width: number }[]; rows: Cell[][] };

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const FONT_DIR = path.join(process.cwd(), "assets", "fonts");
const byName = (a: string, b: string) => a.localeCompare(b, "ru");

// ---------- таблицы ----------

export async function buildXlsx({ title, columns, rows }: Table): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(title.slice(0, 31));
  ws.columns = columns.map((c) => ({ width: c.width / 6 }));
  ws.addRow(columns.map((c) => c.header)).font = { bold: true };
  rows.forEach((r) => ws.addRow(r));
  ws.views = [{ state: "frozen", ySplit: 1 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

type Doc = PDFKit.PDFDocument;

function pdf(options: PDFKit.PDFDocumentOptions, draw: (doc: Doc) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40, font: path.join(FONT_DIR, "DejaVuSans.ttf"), ...options });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.registerFont("regular", readFileSync(path.join(FONT_DIR, "DejaVuSans.ttf")));
    doc.registerFont("bold", readFileSync(path.join(FONT_DIR, "DejaVuSans-Bold.ttf")));
    draw(doc);
    doc.end();
  });
}

/** Таблица с повтором шапки на каждой странице. */
function drawTable(doc: Doc, { columns, rows }: Omit<Table, "title">, rowH = 18) {
  const x0 = doc.page.margins.left;
  const total = columns.reduce((a, c) => a + c.width, 0);
  const row = (cells: Cell[], bold: boolean) => {
    const y = doc.y;
    let x = x0;
    doc.font(bold ? "bold" : "regular").fontSize(9.5).fillColor("#111111");
    cells.forEach((c, i) => {
      doc.text(String(c), x + 3, y + (rowH - 10) / 2, { width: columns[i].width - 6, height: 12, lineBreak: false, ellipsis: true });
      x += columns[i].width;
    });
    doc.moveTo(x0, y + rowH).lineTo(x0 + total, y + rowH).lineWidth(0.5).strokeColor("#cccccc").stroke();
    doc.x = x0;
    doc.y = y + rowH;
  };
  const header = () => row(columns.map((c) => c.header), true);
  header();
  for (const r of rows) {
    if (doc.y + rowH > doc.page.height - doc.page.margins.bottom) {
      doc.addPage();
      header();
    }
    row(r, false);
  }
}

const heading = (doc: Doc, text: string, sub?: string) => {
  doc.font("bold").fontSize(14).fillColor("#111111").text(text, doc.page.margins.left, doc.y);
  if (sub) doc.moveDown(0.2).font("regular").fontSize(9.5).fillColor("#555555").text(sub);
  doc.moveDown(0.8);
};

// ---------- документы ----------

const seatingTable = (people: Participant[]): Table => ({
  title: "Рассадка",
  columns: [
    { header: "№", width: 30 },
    { header: "Имя и фамилия", width: 230 },
    { header: "Стол", width: 50 },
    { header: "Место", width: 55 },
    { header: "Дата и время бронирования", width: 150 },
  ],
  rows: people.map((p, i) => [i + 1, `${p.firstName} ${p.lastName}`, p.tableNumber, p.seatNumber, formatEventTime(p.createdAt)]),
});

const REGISTRATION = { PENDING: "Ожидает", CONFIRMED: "Подтверждена", CANCELLED: "Отменена" } as const;
const GAME = { PENDING: "Ожидает", PARTICIPATING: "Участвует", DECLINED: "Не участвует" } as const;
const LINK = { UNLINKED: "Нет", LINKED: "Да", VERIFICATION_REQUIRED: "Нужна проверка" } as const;

/** Обычный список гостей. Кто кому дарит, здесь не бывает: это отдельная операция. */
const guestsTable = (guests: Guest[]): Table => ({
  title: "Гости",
  columns: [
    { header: "№", width: 36 },
    { header: "ФИО", width: 200 },
    { header: "Telegram", width: 130 },
    { header: "Телефон", width: 110 },
    { header: "Регистрация", width: 95 },
    { header: "Тайный друг", width: 95 },
    { header: "В приложении", width: 95 },
    { header: "Стол", width: 45 },
    { header: "Место", width: 50 },
    { header: "Проверить", width: 230 },
  ],
  rows: guests.map((g, i) => [
    i + 1,
    g.fullName,
    g.username ? `@${g.username}` : "",
    g.phone ? `+${g.phone}` : "",
    REGISTRATION[g.registration],
    GAME[g.game],
    LINK[g.link],
    g.seat?.tableNumber ?? "",
    g.seat?.seatNumber ?? "",
    g.reviewReason ?? "",
  ]),
});

export type EntranceRow = { name: string; table: number | null; seat: number | null; note: string };

/** Все, кого ждут на входе: список организатора плюс брони людей, которых в списке нет. */
export async function entranceList(): Promise<EntranceRow[]> {
  const [guests, bookings, linked] = await Promise.all([
    listGuests(),
    listParticipants(),
    prisma.participant.findMany({ where: { link: "LINKED", telegramId: { not: null } }, select: { telegramId: true } }),
  ]);
  const known = new Set(linked.map((l) => l.telegramId!.toString()));
  return [
    ...guests
      .filter((g) => g.registration !== "CANCELLED" || g.seat)
      .map((g) => ({
        name: g.fullName,
        table: g.seat?.tableNumber ?? null,
        seat: g.seat?.seatNumber ?? null,
        note: g.registration === "CONFIRMED" ? "" : g.registration === "PENDING" ? "не подтверждён" : "отменил участие",
      })),
    ...bookings
      .filter((b) => !known.has(b.telegramId))
      .map((b) => ({ name: `${b.lastName} ${b.firstName}`, table: b.tableNumber, seat: b.seatNumber, note: "нет в списке" })),
  ].sort((a, b) => byName(a.name, b.name));
}

const entrancePdf = (list: EntranceRow[]) =>
  pdf({}, (doc) => {
    heading(doc, "Регистрация на входе", `Рождественский вечер, ${EVENT_DATE_LABEL}. Регистрация с ${EVENT_CHECKIN_LABEL}, начало в ${EVENT_TIME_LABEL}. В списке: ${list.length}`);
    drawTable(
      doc,
      {
        columns: [
          { header: "Пришёл", width: 55 },
          { header: "Имя", width: 240 },
          { header: "Стол", width: 45 },
          { header: "Место", width: 50 },
          { header: "Примечание", width: 125 },
        ],
        rows: list.map((r) => ["☐", r.name, r.table ?? "—", r.seat ?? "—", r.note]),
      },
      21,
    );
  });

const tablesPdf = (people: Participant[]) =>
  pdf({}, (doc) => {
    const bySeat = new Map(people.map((p) => [p.seatId, `${p.firstName} ${p.lastName}`]));
    heading(doc, "Рассадка по столам", `Занято ${people.length} из ${SEATS.length}`);
    const [cols, gap, line] = [2, 20, 15];
    const width = (doc.page.width - doc.page.margins.left - doc.page.margins.right - gap) / cols;
    let y = doc.y;
    for (let i = 0; i < TABLES.length; i += cols) {
      const pair = TABLES.slice(i, i + cols).map((t) => ({ t, seats: SEATS.filter((s) => s.tableNumber === t.number) }));
      const h = Math.max(...pair.map((p) => p.seats.length)) * line + 34;
      if (y + h > doc.page.height - doc.page.margins.bottom) {
        doc.addPage();
        y = doc.page.margins.top;
      }
      pair.forEach(({ t, seats }, c) => {
        const x = doc.page.margins.left + c * (width + gap);
        const taken = seats.filter((s) => bySeat.has(s.id)).length;
        doc.font("bold").fontSize(11).fillColor("#111111").text(`Стол ${t.number}`, x, y, { lineBreak: false });
        doc.font("regular").fontSize(9).fillColor("#777777").text(`${taken} из ${seats.length}`, x, y + 2, { width, align: "right", lineBreak: false });
        seats.forEach((s, n) => {
          const name = bySeat.get(s.id);
          doc.fillColor("#777777").text(String(s.seatNumber), x, y + 19 + n * line, { width: 18, align: "right", lineBreak: false });
          doc.fillColor(name ? "#111111" : "#bbbbbb").text(name ?? "свободно", x + 26, y + 19 + n * line, { width: width - 26, height: 12, lineBreak: false, ellipsis: true });
        });
      });
      y += h;
    }
  });

const schemePdf = (people: Participant[], reserved: Set<string>) =>
  pdf({ layout: "landscape", margins: { top: 28, left: 28, right: 28, bottom: 0 } }, (doc) => {
    const m = doc.page.margins.left;
    doc.font("bold").fontSize(13).fillColor("#111111").text("Схема рассадки", m, m, { lineBreak: false });
    doc.font("regular").fontSize(9).fillColor("#555555");
    doc.text(`Занято ${people.length} из ${SEATS.length}. Закрашено — занято, пунктир — резерв`, m, m + 3, { width: doc.page.width - m * 2, align: "right", lineBreak: false });
    const top = m + 24;
    const k = Math.min((doc.page.width - m * 2) / HALL.width, (doc.page.height - top - m) / HALL.height);
    const taken = new Set(people.map((p) => p.seatId));
    const left = (doc.page.width - HALL.width * k) / 2;
    // Подписи — в координатах страницы, после чертежа: в масштабе зала pdfkit считает, что текст не влез, и добавляет страницы
    const labels: (() => void)[] = [];
    const label = (text: string, x: number, y: number, w: number, size: number, color: string) =>
      labels.push(() => doc.fontSize(size * k).fillColor(color).text(text, left + (x - w / 2) * k, top + (y - size * 0.62) * k, { width: w * k, align: "center", lineBreak: false }));

    doc.save().translate(left, top).scale(k);
    doc.lineWidth(4).strokeColor("#333333").rect(0, 0, HALL.width, HALL.height).stroke();
    doc.lineWidth(2).rect(STAGE.x, STAGE.y, STAGE.width, STAGE.height).fillAndStroke("#f3efe6", "#999999");
    label("Сцена", STAGE.x + STAGE.width / 2, STAGE.height / 2, 400, 40, "#777777");
    for (const r of ROOMS) {
      doc.rect(r.x, r.y, r.width, r.height).fillAndStroke("#eeeeee", "#999999");
      label(r.name, r.x + r.width / 2, r.y + r.height / 2, r.width, 17, "#777777");
    }
    for (const p of PILLARS) doc.rect(p.x, p.y, p.size, p.size).fill("#888888");
    for (const t of TABLES) {
      doc.save().rotate(t.rotation, { origin: [t.x, t.y] });
      doc.roundedRect(t.x - SIZES.table.w / 2, t.y - SIZES.table.h / 2, SIZES.table.w, SIZES.table.h, 8).fillAndStroke("#ffffff", "#555555");
      doc.restore();
      label(String(t.number), t.x, t.y, 160, 52, "#111111");
    }
    for (const s of SEATS) {
      doc.save().rotate(s.rotation, { origin: [s.x, s.y] });
      doc.roundedRect(s.x - s.width / 2, s.y - s.height / 2, s.width, s.height, 6);
      if (taken.has(s.id)) doc.fillAndStroke("#355442", "#355442");
      else if (reserved.has(s.id)) doc.dash(6, { space: 4 }).fillAndStroke("#ffffff", "#8a7c5e").undash();
      else doc.fillAndStroke("#ffffff", "#777777");
      doc.restore();
      label(String(s.seatNumber), s.x, s.y, 60, 19, taken.has(s.id) ? "#ffffff" : "#333333");
    }
    doc.restore().font("bold");
    labels.forEach((draw) => draw());
  });

export async function buildExport(kind: ExportKind): Promise<{ data: Buffer; filename: string; contentType: string }> {
  const date = new Date().toISOString().slice(0, 10);
  const [name, ext] = kind.split("_") as [string, "xlsx" | "pdf"];
  const build = async () => {
    switch (kind) {
      case "seating_xlsx":
        return buildXlsx(seatingTable(await listParticipants()));
      case "seating_pdf": {
        const t = seatingTable(await listParticipants());
        return pdf({}, (doc) => {
          heading(doc, "Рождественский вечер — рассадка");
          drawTable(doc, t);
        });
      }
      case "guests_xlsx":
        return buildXlsx(guestsTable(await listGuests()));
      case "tables_pdf":
        return tablesPdf(await listParticipants());
      case "entrance_pdf":
        return entrancePdf(await entranceList());
      case "scheme_pdf": {
        const reserved = await prisma.seat.findMany({ where: { reserved: true }, select: { id: true } });
        return schemePdf(await listParticipants(), new Set(reserved.map((r) => r.id)));
      }
    }
  };
  return { data: await build(), filename: `${name}-${date}.${ext}`, contentType: ext === "xlsx" ? XLSX : "application/pdf" };
}

/** Отдельная защищённая выгрузка: вызывающий обязан проверить права и записать просмотр в журнал. */
export async function buildPairsExport(pairs: { giver: string; receiver: string }[]) {
  return {
    data: await buildXlsx({
      title: "Тайный друг",
      columns: [
        { header: "Кто дарит", width: 210 },
        { header: "Кому", width: 210 },
      ],
      rows: pairs.map((p) => [p.giver, p.receiver]),
    }),
    filename: `secret-friend-${new Date().toISOString().slice(0, 10)}.xlsx`,
    contentType: XLSX,
  };
}
