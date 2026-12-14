import { listParticipants } from "@/lib/booking/admin";
import { adminRoute } from "@/lib/admin-route";
import { buildExport, type ExportFormat } from "@/lib/export";
import { fail } from "@/lib/http";

export const GET = adminRoute(async (req) => {
  const format = req.nextUrl.searchParams.get("format");
  if (format !== "xlsx" && format !== "pdf") return fail(400, "invalid_format");
  const file = await buildExport(format as ExportFormat, await listParticipants());
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `attachment; filename="${file.filename}"`,
      "Cache-Control": "no-store",
    },
  });
});
