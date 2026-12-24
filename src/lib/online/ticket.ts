import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";

/** Сколько действует пропуск в общую прогулку: хватает, чтобы сразу подключиться */
const TTL_SECONDS = 120;

const hmac = (data: string, secret: string) => createHmac("sha256", secret).update(data).digest("base64url");

/** Обезличенный код человека на сервере прогулки */
const codeOf = (id: number, secret: string) => hmac(`user:${id}`, secret).slice(0, 22);

/** Расписка сервера прогулки о подарке (giftReceipt в relay.mjs): годится только тому, кому подарили. null — чужая или поддельная */
export function readGift(receipt: string, id: number, secret: string, now = Date.now()): { key: string; bit: number } | null {
  const [body, sig] = receipt.split(".");
  if (!body || !sig) return null;
  const [want, given] = [Buffer.from(hmac(body, secret)), Buffer.from(sig)];
  if (want.length !== given.length || !timingSafeEqual(want, given)) return null;
  const p = JSON.parse(Buffer.from(body, "base64url").toString()) as { gift?: number; from?: string; to?: string; exp?: number };
  if (typeof p.gift !== "number" || typeof p.from !== "string" || p.to !== codeOf(id, secret) || !(Number(p.exp) > now / 1000)) return null;
  return { key: `gift:${p.from}:${p.to}:${p.gift}`, bit: p.gift };
}

/**
 * Пропуск для сервера общей прогулки (server/online/relay.mjs). Telegram ID туда не попадает, только его обезличенный код:
 * по нему сервер узнаёт, что человек зашёл со второго устройства.
 */
export function createTicket({ id, name, sees, owns = 0, gold = false }: { id: number; name: string; sees: boolean; /** купленные вещи, маска */ owns?: number; gold?: boolean }, secret: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ u: codeOf(id, secret), n: name, s: sees, w: owns, ...(gold && { g: true }), exp: Math.floor(now / 1000) + TTL_SECONDS })).toString("base64url");
  return `${body}.${hmac(body, secret)}`;
}

/** Жёлтый свитер в прогулке: ник из GOLD_HERO_USERNAMES */
export const isGold = (username?: string) => !!username && env.goldHeroUsernames.includes(username.toLowerCase());

/** Имя над головой: имя и первая буква фамилии, без управляющих и невидимых знаков */
export function displayName(first = "", last = ""): string {
  const clean = (s: string) => s.replace(/[\p{C}\p{Z}]+/gu, " ").trim();
  const [a, b] = [[...clean(first)].slice(0, 20).join(""), [...clean(last)][0]];
  return b ? `${a} ${b}.` : a;
}
