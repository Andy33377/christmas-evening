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
