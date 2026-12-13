import { z } from "zod";

const namePart = z
  .string()
  .trim()
  .min(1, "Обязательное поле")
  .max(50, "Слишком длинно")
  .regex(/^\p{L}[\p{L}\s'’.-]*$/u, "Только буквы");

export const bookingSchema = z.object({
  seatId: z.string().regex(/^T\d{2}-S\d{2}$/),
  firstName: namePart,
  lastName: namePart,
});

export const seatIdSchema = z.string().regex(/^T\d{2}-S\d{2}$/);
export const stateSchema = z.object({ state: z.enum(["WAITING", "OPEN", "CLOSED"]) });
export const moveSchema = z.object({ seatId: seatIdSchema });
export const reserveSchema = z.object({ note: z.string().trim().max(80).optional() });
