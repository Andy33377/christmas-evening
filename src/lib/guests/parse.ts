/**
 * Разбор списка организатора: вставленный текст, CSV или строки Excel.
 * Одна строка — один человек: ФИО, @username / username / телефон, отметка ⛔️ (ждёт завершения регистрации).
 * Ничего не угадываем: всё неоднозначное уходит в ручную проверку (reviewReason).
 */
export type ParsedGuest = {
  fullName: string;
  username: string | null;
  phone: string | null;
  gender: "MALE" | "FEMALE" | null;
  pending: boolean;
  reviewReason: string | null;
};

const PENDING_RE = /⛔\uFE0F?|\bpending\b|ожида(?:ет|ние|ющий)/giu;
/** Пометка пола: «(м)», «(ж)» или отдельная колонка. Одиночная буква в имени — это инициал, её не трогаем. */
const GENDER_RE = /\(\s*(м|ж|муж|жен|m|f)\.?\s*\)|(?:^|[,;|\t])\s*(м|ж|муж|жен|мужской|женский|парень|девушка)\.?\s*(?=$|[,;|\t])/iu;
const USERNAME_RE = /^[a-z][a-z0-9_]{3,31}$/i;

export const normalizeName = (s: string) => s.toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();
export const normalizeUsername = (s: string) => s.replace(/^@/, "").trim().toLowerCase();

/** Номер с кодом страны. «77566217», «0775 66217» и «+373 775 66217» — один и тот же (Приднестровье/Молдова). */
export const normalizePhone = (s: string) =>
  s
    .replace(/\D/g, "")
    .replace(/^00/, "")
    .replace(/^0?(?=\d{8}$)/, "373");

export function parseLine(raw: string): ParsedGuest | null {
  let line = raw.normalize("NFC").replace(/[\u00a0\u200b-\u200d\u2060]/g, " ");
  const pending = new RegExp(PENDING_RE.source, "iu").test(line);
  line = line.replace(PENDING_RE, " ").trim();
  const mark = GENDER_RE.exec(line);
  const gender = mark ? (/^[мmп]/i.test(mark[1] ?? mark[2]) ? "MALE" : "FEMALE") : null;
  if (mark) line = line.replace(mark[0], " ; ");
  line = line.replace(/^\s*\d{1,3}\s*[.)]\s*/, "").replace(/\s+/g, " ").trim();
  if (!line) return null;

  const reasons: string[] = [];
  const usernames: string[] = [];
  let phone: string | null = null;

  line = line.replace(/(?:https?:\/\/)?t\.me\/([a-z0-9_]+)\/?/gi, " @$1 ");
  line = line.replace(/@\s?([^\s,;|]*)/g, (_, u: string) => {
    if (USERNAME_RE.test(u)) usernames.push(u.toLowerCase());
    else reasons.push("Некорректный username");
    return " ";
  });
  // цифры внутри слова — часть username без @, а не телефон
  line = line.replace(/(?<![\p{L}\d_])\+?\d[\d\s().-]{4,}\d(?![\p{L}\d_])/gu, (m) => {
    const digits = normalizePhone(m);
    if (digits.length >= 8 && digits.length <= 15 && !phone) phone = digits;
    else reasons.push(phone ? "Несколько телефонов" : "Неполный телефон");
    return " ";
  });

  const words = line.replace(/[,;|\t"«»()]/g, " ").split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w));
  const hasCyrillic = words.some((w) => /\p{Script=Cyrillic}/u.test(w));
  const nameWords: string[] = [];
  for (const w of words) {
    // username без @ узнаём, только если имя написано кириллицей или в слове есть цифры/подчёркивание
    if (USERNAME_RE.test(w) && (hasCyrillic || /[\d_]/.test(w))) usernames.push(w.toLowerCase());
    else if (/\d/.test(w)) reasons.push("Непонятный фрагмент в строке");
    else nameWords.push(w);
  }

  const unique = [...new Set(usernames)];
  if (unique.length > 1) reasons.push("Несколько username");
  const username = unique.length === 1 ? unique[0] : null;
  const fullName = nameWords.join(" ").slice(0, 100);
  if (!fullName) {
    if (!username && !phone) return null;
    reasons.push("Нет имени");
  } else if (nameWords.length === 1) reasons.push("Указано только одно слово вместо ФИО");
  if (!username && !phone) reasons.push("Нет контакта");

  return { fullName: fullName || `@${username ?? phone}`, username, phone, gender, pending, reviewReason: [...new Set(reasons)].join("; ") || null };
}

const isHeader = (line: string) => /(фио|имя|name)/i.test(line) && /(username|юзернейм|телефон|phone|контакт|telegram|статус)/i.test(line) && !line.includes("@");

export function parseGuestList(text: string): ParsedGuest[] {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  return lines.filter((l) => !isHeader(l)).map(parseLine).filter((g): g is ParsedGuest => !!g);
}
