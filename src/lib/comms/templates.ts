import { EVENT_CHECKIN_LABEL, EVENT_DATE_LABEL, EVENT_TIME_LABEL } from "@/lib/time";

export const TEMPLATE_KEYS = ["invite", "finish_registration", "seating_open", "friend_published", "friend_reminder", "reminder", "custom"] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export const TEMPLATES: Record<TemplateKey, { title: string; body: string }> = {
  invite: {
    title: "Первичное приглашение",
    body: "Привет! {дата} в {время} — рождественский вечер в церкви «Спасение». Регистрация гостей с {сбор}.\n\nВот твоя личная ссылка на приложение: в нём можно выбрать место и поучаствовать в «Тайном друге».\n{ссылка}\n\nСсылка только для тебя, не пересылай её. Если не хочешь получать такие сообщения, ответь «стоп».",
  },
  finish_registration: {
    title: "Завершение регистрации",
    body: "Привет! Твоя регистрация на рождественский вечер {дата} ещё не завершена. Открой личную ссылку, это займёт минуту:\n{ссылка}",
  },
  seating_open: { title: "Открытие рассадки", body: "Всё готово к рождественскому вечеру. Выбери своё место в интерактивном зале:\n{ссылка}" },
  friend_published: { title: "Тайный друг", body: "Твой Тайный друг уже определён. Открой приложение, чтобы узнать, кому ты подготовишь подарок:\n{ссылка}" },
  friend_reminder: {
    title: "Тайный друг: ещё не открыл",
    body: "Привет! Ты ещё не посмотрел(а), кому готовишь подарок в «Тайном друге». Тебя тоже кто-то ждёт с подарком {дата}, так что загляни заранее:\n{ссылка}",
  },
  reminder: { title: "Напоминание", body: "Напоминаем: рождественский вечер {дата} в {время}, регистрация гостей с {сбор}. Твоё место и билет в приложении:\n{ссылка}" },
  custom: { title: "Своё сообщение", body: "" },
};

const VARS = ["имя", "дата", "время", "сбор", "ссылка"];

/** Переменные, которых мы не знаем, — чтобы опечатка не ушла людям. */
export const unknownVars = (body: string) => [...body.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]).filter((v) => !VARS.includes(v));

export function renderTemplate(body: string, vars: { name: string; link: string }): string {
  const values: Record<string, string> = { имя: vars.name, дата: EVENT_DATE_LABEL, время: EVENT_TIME_LABEL, сбор: EVENT_CHECKIN_LABEL, ссылка: vars.link };
  return body.replace(/\{([^{}]*)\}/g, (all, key: string) => values[key] ?? all);
}
