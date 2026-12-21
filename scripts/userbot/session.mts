import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

/** Сессия хранится только в зашифрованном виде (AES-256-GCM, ключ — USERBOT_SESSION_KEY). */
export function encryptSession(session: string, passphrase: string): string {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", scryptSync(passphrase, salt, 32), iv);
  const data = Buffer.concat([c.update(session, "utf8"), c.final()]);
  return ["v1", salt, iv, c.getAuthTag(), data].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

export function decryptSession(value: string, passphrase: string): string {
  const [v, ...rest] = value.trim().split(".");
  if (v !== "v1" || rest.length !== 4) throw new Error("USERBOT_SESSION: неизвестный формат, выполните npm run userbot:login");
  const [salt, iv, tag, data] = rest.map((p) => Buffer.from(p, "base64url"));
  const d = createDecipheriv("aes-256-gcm", scryptSync(passphrase, salt, 32), iv, { authTagLength: 16 });
  d.setAuthTag(tag);
  try {
    return Buffer.concat([d.update(data), d.final()]).toString("utf8");
  } catch {
    throw new Error("USERBOT_SESSION: неверный USERBOT_SESSION_KEY");
  }
}

export function requireEnv(name: string, minLength = 1): string {
  const v = process.env[name] ?? "";
  if (v.length < minLength) throw new Error(`Не задано ${name}${minLength > 1 ? ` (минимум ${minLength} символов)` : ""}`);
  return v;
}
