import { listParticipants } from "@/lib/booking/admin";
import { adminRoute } from "@/lib/admin-route";
import { buildPdf, buildXlsx } from "@/lib/export";
import { fail } from "@/lib/http";

export const GET = adminRoute(async (req) => {
  const format = req.nextUrl.searchParams.get("format");
  const rows = await listParticipants();
  const date = new Date().toISOString().slice(0, 10);

  if (format === "xlsx") {
    return new Response(new Uint8Array(await buildXlsx(rows)), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="seating-${date}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  }
  if (format === "pdf") {
    return new Response(new Uint8Array(await buildPdf(rows)), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="seating-${date}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  }
  return fail(400, "invalid_format");
});
