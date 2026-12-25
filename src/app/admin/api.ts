import { getInitData } from "@/lib/telegram/webapp-client";

const ERRORS: Record<string, string> = {
  taken: "Это место уже занято.",
  reserved: "Это место зарезервировано.",
  not_found: "Запись не найдена. Возможно, её уже изменили.",
  unknown_seat: "Такого места нет.",
  bot_blocked: "Откройте чат с ботом и нажмите «Запустить», затем повторите.",
  send_failed: "Telegram не принял сообщение. Попробуйте ещё раз.",
  rate_limited: "Слишком часто. Подождите минуту.",
  invalid_input: "Проверьте поля: имя, username (латиница, от 4 символов) или телефон заполнены неверно.",
  invalid_file: "Не удалось прочитать файл. Нужен CSV или Excel (.xlsx) до 1 МБ.",
  in_published_round: "Пары уже опубликованы. Сначала выведите человека в разделе «Тайный друг», чтобы никто не остался без подарка.",
  in_round: "Человек участвует в жеребьёвке. Вместо удаления отмените регистрацию.",
  already_linked: "Аккаунт уже привязан.",
  opted_out: "Человек отказался от сообщений.",
  published: "Жеребьёвка уже опубликована.",
  too_few: "Нужно хотя бы два подтверждённых участника.",
  impossible: "С такими запретами пары составить нельзя. Уберите часть запретов.",
  gender_missing: "Не у всех участников отмечено, парень это или девушка. Отметьте их ниже или выключите правило.",
  too_many_males: "Парней больше, чем девушек, поэтому кому-то из парней неизбежно достанется парень. Выключите правило или измените состав.",
  stale: "Состав или запреты изменились. Проведите жеребьёвку заново.",
  nothing_to_publish: "Сначала проведите жеребьёвку.",
  no_round: "Нет опубликованной жеребьёвки.",
  not_playing: "Этого человека нет в опубликованных парах.",
  already_playing: "Человек уже участвует.",
  viewer_only: "У вас доступ только к общей аналитике.",
  invalid_usernames: "Проверьте список: в username только латиница, цифры и _, от 4 символов.",
  superadmin_only: "Доступно только главному администратору.",
  unknown_variable: "В тексте неизвестная переменная. Доступны {имя}, {дата}, {время}, {ссылка}.",
  empty_body: "Напишите текст сообщения.",
  same: "Выберите двух разных людей.",
  broadcast_running: "Предыдущая рассылка ещё не закончена. Продолжите её или отмените.",
  nobody_left: "Отправлять некому: этот текст уже получили все.",
  no_group: "Сначала подключите группу.",
  just_posted: "Пост только что отправлен. Если нужен ещё один, подождите полминуты.",
  group_denied: "Telegram не принял пост. Проверьте, что бот есть в группе и ему можно писать.",
  group_unknown: "Telegram не ответил. Загляните в группу: пост мог дойти. Повторить можно через полминуты.",
};

export class Unauthorized extends Error {}
export class ApiError extends Error {
  constructor(readonly code: string) {
    super(ERRORS[code] ?? "Не удалось выполнить действие.");
  }
}

/** Админка открыта внутри Telegram — авторизация по initData, без входа через сайт. */
export const inTelegram = () => !!getInitData();

async function request(path: string, method: string, body?: unknown) {
  const headers = new Headers();
  if (body !== undefined && !(body instanceof FormData)) headers.set("Content-Type", "application/json");
  const initData = getInitData();
  if (initData) headers.set("Authorization", `tma ${initData}`);
  const r = await fetch(path, { method, cache: "no-store", headers, body: body === undefined || body instanceof FormData ? body : JSON.stringify(body) });
  if (r.status === 401) throw new Unauthorized();
  if (!r.ok) throw new ApiError((await r.json().catch(() => ({}))).error ?? "");
  return r;
}

export async function api<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  return (await request(`/api/admin/${path}`, method, body)).json();
}

export async function download(path: string) {
  const r = await request(`/api/admin/${path}`, "POST");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = /filename="(.+?)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "export";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
