import { NPC_IDS } from "./game/npc";
import { z } from "zod";
import { TEMPLATE_KEYS } from "@/lib/comms/templates";
import { TITHE_STARS } from "@/lib/tithe/rules";
import { ITEMS, type ItemId } from "@/lib/shop/items";
import { GOLD, HEROES } from "@/lib/heroes";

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

export const titheSchema = z.object({ stars: z.number().int().min(TITHE_STARS.min).max(TITHE_STARS.max) });
export const shopSchema = z.object({ item: z.enum(ITEMS.map((i) => i.id) as [ItemId, ...ItemId[]]) });
export const playerSchema = z.object({ nick: z.string().max(60), hero: z.enum([...HEROES, GOLD]) });
export const hereSchema = z.object({ here: z.boolean() });
export const finishSchema = z.object({ what: z.string().max(20) });
export const answerSchema = z.object({ id: z.string().max(20), option: z.number().int().min(0).max(3) });
export const periodSchema = z.enum(["all", "week", "day"]);
/** username null — персонаж снова играет сам */
export const npcSchema = z.object({ npc: z.enum(NPC_IDS), username: z.string().trim().regex(/^@?[A-Za-z][A-Za-z0-9_]{3,31}$/).nullable() });
export const playerActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("block"), on: z.boolean() }),
  z.object({ action: z.literal("rename") }),
  z.object({ action: z.literal("reward"), xp: z.number().int().min(5).max(500) }),
]);
export const seatIdSchema = z.string().regex(/^T\d{2}-S\d{2}$/);
export const stateSchema = z.object({ state: z.enum(["WAITING", "OPEN", "CLOSED"]) });
export const moveSchema = z.object({ seatId: seatIdSchema });
export const seatsSchema = z.object({ seatIds: z.array(seatIdSchema).min(1).max(200), reserved: z.boolean(), note: z.string().trim().max(80).optional() });
export const broadcastSchema = z.discriminatedUnion("action", [
  // подпись к картинке в Telegram — до 1024 знаков
  z.object({ action: z.enum(["test", "group", "start"]), kind: z.enum(["quest", "gifts", "open", "soon"]), body: z.string().trim().min(1).max(1000) }),
  z.object({ action: z.literal("send") }),
  z.object({ action: z.literal("cancel") }),
]);
export const reserveSchema = z.object({ note: z.string().trim().max(80).optional() });

const registration = z.enum(["PENDING", "CONFIRMED", "CANCELLED"]);
const game = z.enum(["PENDING", "PARTICIPATING", "DECLINED"]);
const gender = z.enum(["MALE", "FEMALE"]).or(z.literal("").transform(() => null)).nullable();
const username = z.string().trim().regex(/^@?[A-Za-z][A-Za-z0-9_]{3,31}$/).or(z.literal("")).nullable();
const phone = z.string().trim().regex(/^\+?[\d\s().-]{8,25}$/).or(z.literal("")).nullable();

export const guestPatchSchema = z
  .object({
    fullName: z.string().trim().min(1).max(100),
    username,
    phone,
    gender,
    registration,
    game,
    reviewed: z.boolean(),
    optedOut: z.boolean(),
  })
  .partial()
  .strict();
export const guestCreateSchema = guestPatchSchema.extend({ fullName: z.string().trim().min(1).max(100) });
export const guestActionSchema = z.object({ action: z.enum(["confirm_link", "unlink", "invite"]) });
export const importSchema = z.object({ text: z.string().max(200_000), commit: z.boolean().default(false) });

const id = z.number().int().positive();
export const friendActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("generate") }),
  z.object({ action: z.literal("publish") }),
  z.object({ action: z.literal("archive") }),
  z.object({ action: z.literal("withdraw"), participantId: id }),
  z.object({ action: z.literal("add_late"), participantId: id, force: z.boolean().default(false) }),
  z.object({ action: z.literal("exclude"), a: id, b: id, mutual: z.boolean().default(true) }),
  z.object({ action: z.literal("unexclude"), id }),
  z.object({ action: z.literal("tag"), ids: z.array(id).min(1).max(500), gender: z.enum(["MALE", "FEMALE"]) }),
  z.object({ action: z.literal("rule"), on: z.boolean() }),
  z.object({ action: z.literal("trial"), giver: z.string().regex(/^\d{1,18}$/), receiver: z.string().regex(/^(\d{1,18}|@[a-z][a-z0-9_]{3,31})$/) }),
  z.object({ action: z.literal("trial_end") }),
]);
export const announcementSchema = z.object({ title: z.string().trim().min(1).max(100), body: z.string().trim().min(1).max(1000) });
export const grantSchema = z.object({
  usernames: z.array(z.string().trim().regex(/^@?[A-Za-z][A-Za-z0-9_]{3,31}$/)).min(1).max(20),
  role: z.enum(["ADMIN", "VIEWER"]),
});
export const revokeSchema = z.union([z.object({ id: z.string().regex(/^\d{1,18}$/) }).strict(), z.object({ username: z.string().max(33) }).strict()]);
export const settingsSchema = z.object({ showNames: z.boolean() }).or(z.object({ openToAll: z.boolean() }));
export const opensAtSchema = z.object({ opensAt: z.iso.datetime().refine((v) => Date.parse(v) > Date.now()).nullable() });
export const groupPostSchema = z.object({ to: z.enum(["me", "group"]), text: z.string().trim().min(1).max(4000) });

/** Числовой id из адреса; null — некорректный. */
export function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const channel = z.enum(["BOT", "USERBOT"]);
const messageBody = z.string().trim().min(1).max(3500);
export const commsActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save_template"), key: z.enum(TEMPLATE_KEYS), body: messageBody }),
  z.object({ action: z.literal("draft"), channel, template: z.enum(TEMPLATE_KEYS), body: messageBody, participantIds: z.array(id).min(1).max(1000) }),
  z.object({ action: z.literal("confirm"), channel }),
  z.object({ action: z.literal("cancel"), channel }),
  z.object({ action: z.literal("pause") }),
  z.object({ action: z.literal("resume") }),
  z.object({ action: z.literal("test"), body: messageBody }),
  z.object({ action: z.literal("send_bot") }),
]);

export const EXPORT_KINDS = ["seating_xlsx", "seating_pdf", "guests_xlsx", "tables_pdf", "scheme_pdf", "entrance_pdf"] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];
export const exportSchema = z.object({ kind: z.enum(EXPORT_KINDS) });

/** расписка сервера прогулки о подарке */
export const giftSchema = z.object({ receipt: z.string().min(20).max(600) });
