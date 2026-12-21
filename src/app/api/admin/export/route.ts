import { adminRoute } from "@/lib/admin-route";
import { buildExport } from "@/lib/export";
import { fail, file } from "@/lib/http";
import { exportSchema } from "@/lib/validation";

export const GET = adminRoute(async (req) => {
  const parsed = exportSchema.safeParse({ kind: req.nextUrl.searchParams.get("kind") });
  return parsed.success ? file(await buildExport(parsed.data.kind)) : fail(400, "invalid_format");
});
