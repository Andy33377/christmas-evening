import ExcelJS from "exceljs";
import { adminRoute } from "@/lib/admin-route";
import { importGuests, previewImport } from "@/lib/guests/service";
import { fail, json } from "@/lib/http";
import { importSchema } from "@/lib/validation";

const MAX_FILE = 1024 * 1024;

/**
 * JSON { text, commit } — разбор или импорт списка.
 * multipart file (.csv/.xlsx) — вернуть содержимое текстом, чтобы его проверили перед импортом.
 */
export const POST = adminRoute(async (req, adminId) => {
  if (req.headers.get("content-type")?.startsWith("multipart/form-data")) {
    const file = (await req.formData().catch(() => null))?.get("file");
    if (!(file instanceof File) || file.size > MAX_FILE) return fail(400, "invalid_file");
    if (!/\.xlsx$/i.test(file.name)) return json({ text: (await file.text()).slice(0, 200_000) });
    try {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await file.arrayBuffer());
      const lines: string[] = [];
      wb.worksheets[0]?.eachRow((row) => {
        const cells: string[] = [];
        row.eachCell((c) => cells.push(c.text.replace(/\s+/g, " ").trim()));
        lines.push(cells.join("; "));
      });
      return json({ text: lines.join("\n").slice(0, 200_000) });
    } catch {
      return fail(400, "invalid_file");
    }
  }
  const parsed = importSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_input");
  return json(parsed.data.commit ? await importGuests(adminId, parsed.data.text) : { rows: await previewImport(parsed.data.text) });
});
