import path from "node:path";
import { readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import type { Participant } from "@/lib/booking/admin";
import { formatEventTime } from "@/lib/time";

const HEADERS = ["№", "Имя и фамилия", "Стол", "Место", "Дата и время бронирования"];

function toRows(participants: Participant[]) {
  // listParticipants уже сортирует по столу и месту
  return participants.map((p, i) => [
    i + 1,
    `${p.firstName} ${p.lastName}`,
    p.tableNumber,
    p.seatNumber,
    formatEventTime(p.createdAt),
  ]);
}

export async function buildXlsx(participants: Participant[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Рассадка");
  ws.columns = [{ width: 6 }, { width: 32 }, { width: 8 }, { width: 8 }, { width: 24 }];
  ws.addRow(HEADERS).font = { bold: true };
  toRows(participants).forEach((r) => ws.addRow(r));
  ws.views = [{ state: "frozen", ySplit: 1 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const FONT_DIR = path.join(process.cwd(), "assets", "fonts");

export function buildPdf(participants: Participant[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40, font: path.join(FONT_DIR, "DejaVuSans.ttf") });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.registerFont("regular", readFileSync(path.join(FONT_DIR, "DejaVuSans.ttf")));
    doc.registerFont("bold", readFileSync(path.join(FONT_DIR, "DejaVuSans-Bold.ttf")));

    const cols = [30, 230, 50, 55, 150]; // ширины колонок
    const x0 = doc.page.margins.left;
    const rowH = 18;

    const drawRow = (cells: (string | number)[], bold = false) => {
      if (doc.y + rowH > doc.page.height - doc.page.margins.bottom) doc.addPage();
      const y = doc.y;
      let x = x0;
      doc.font(bold ? "bold" : "regular").fontSize(9.5);
      cells.forEach((c, i) => {
        doc.text(String(c), x + 3, y + 4, { width: cols[i] - 6, lineBreak: false, ellipsis: true });
        x += cols[i];
      });
      doc
        .moveTo(x0, y + rowH)
        .lineTo(x0 + cols.reduce((a, b) => a + b), y + rowH)
        .lineWidth(0.5)
        .strokeColor("#cccccc")
        .stroke();
      doc.y = y + rowH;
    };

    doc.font("bold").fontSize(14).text("Рождественский вечер — рассадка", x0, doc.y);
    doc.moveDown(0.8);
    drawRow(HEADERS, true);
    toRows(participants).forEach((r) => drawRow(r));
    doc.end();
  });
}

export type ExportFormat = "xlsx" | "pdf";

export async function buildExport(format: ExportFormat, participants: Participant[]) {
  const date = new Date().toISOString().slice(0, 10);
  return format === "xlsx"
    ? {
        data: await buildXlsx(participants),
        filename: `seating-${date}.xlsx`,
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }
    : { data: await buildPdf(participants), filename: `seating-${date}.pdf`, contentType: "application/pdf" };
}
