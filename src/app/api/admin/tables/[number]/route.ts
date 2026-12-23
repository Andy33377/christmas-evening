import { reserveTable, unreserveTable } from "@/lib/booking/admin";
import { adminRoute } from "@/lib/admin-route";
import { fail, json } from "@/lib/http";
import { reserveSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ number: string }> };

const tableNumber = async (ctx: Ctx) => {
  const n = Number((await ctx.params).number);
  return Number.isInteger(n) && n > 0 && n < 1000 ? n : null;
};

/** Зарезервировать все свободные места стола. */
export const POST = adminRoute<Ctx>(async (req, adminId, ctx) => {
  const n = await tableNumber(ctx);
  const body = reserveSchema.safeParse((await req.json().catch(() => ({}))) ?? {});
  if (n === null || !body.success) return fail(400, "invalid_input");
  const r = await reserveTable(adminId, n, body.data.note);
  return r.ok ? json(r) : fail(404, r.error);
});

/** Снять резерв со всего стола. */
export const DELETE = adminRoute<Ctx>(async (_req, adminId, ctx) => {
  const n = await tableNumber(ctx);
  if (n === null) return fail(400, "invalid_input");
  const r = await unreserveTable(adminId, n);
  return r.ok ? json(r) : fail(404, r.error);
});
