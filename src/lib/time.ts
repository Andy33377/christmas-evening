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

/** 26 декабря 2026, 16:30 по Кишинёву (UTC+2) */
export const EVENT_START = new Date("2026-12-26T16:30:00+02:00");
export const EVENT_DATE_LABEL = "26 декабря";
export const EVENT_TIME_LABEL = "16:30";

export function plural(n: number, [one, few, many]: [string, string, string]): string {
  const d = n % 10;
  const h = n % 100;
  return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
}
