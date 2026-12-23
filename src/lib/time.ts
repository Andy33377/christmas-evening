/** Время хранится в UTC, показывается в часовом поясе мероприятия. */
export const EVENT_TIMEZONE = process.env.NEXT_PUBLIC_EVENT_TIMEZONE ?? "Europe/Chisinau";

const formatter = new Intl.DateTimeFormat("ru-RU", {
  timeZone: EVENT_TIMEZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export function formatEventTime(iso: string | Date): string {
  return formatter.format(typeof iso === "string" ? new Date(iso) : iso);
}

const opening = new Intl.DateTimeFormat("ru-RU", { timeZone: EVENT_TIMEZONE, weekday: "long", day: "numeric", month: "long" });
const clock = new Intl.DateTimeFormat("ru-RU", { timeZone: EVENT_TIMEZONE, hour: "2-digit", minute: "2-digit" });
/** «пятница, 25 декабря, 17:00» */
export const openingLabel = (iso: string) => `${opening.format(new Date(iso))}, ${clock.format(new Date(iso))}`;

/** «2026-12-25T17:00» из поля ввода — это время мероприятия, а не часового пояса телефона */
export function eventLocalToIso(local: string): string | null {
  const utc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) ? Date.parse(`${local}:00Z`) : NaN;
  if (Number.isNaN(utc)) return null;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: EVENT_TIMEZONE, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(utc).map((p) => [p.type, Number(p.value)]),
  );
  return new Date(2 * utc - Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute)).toISOString();
}

/** Начало вечера: 26 декабря 2026, 17:00 по Кишинёву (UTC+2). Гостей на входе регистрируют с 16:00 */
export const EVENT_START = new Date("2026-12-26T17:00:00+02:00");
export const EVENT_DATE_LABEL = "26 декабря";
export const EVENT_TIME_LABEL = "17:00";
export const EVENT_CHECKIN_LABEL = "16:00";

export function plural(n: number, [one, few, many]: [string, string, string]): string {
  const d = n % 10;
  const h = n % 100;
  return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
}
