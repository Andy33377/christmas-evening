import { expect, type Locator, type Page } from "@playwright/test";
import pg from "pg";
import { E2E } from "./env";
import { SEATS, TABLES } from "../src/lib/hall-layout";
import { signInitData } from "../src/lib/telegram/init-data";
import { webhookSecret } from "../src/lib/telegram/bot-api";
import { WALK_START } from "../src/lib/walk";
import type { APIRequestContext } from "@playwright/test";

type State = "WAITING" | "OPEN" | "CLOSED";

export async function sql(query: string, params: unknown[] = []) {
  const client = new pg.Client({ connectionString: E2E.databaseUrl });
  await client.connect();
  try {
    return (await client.query(query, params)).rows;
  } finally {
    await client.end();
  }
}

export async function resetDb(state: State = "OPEN") {
  await sql(`TRUNCATE "Booking","User","Admin","AdminInvite","AuditLog","EventSettings","Seat","LoginRequest","Participant","SecretFriendRound","Announcement","MessageTemplate","TithePayment","Purchase","Player","NpcRole","BotUser","Broadcast" RESTART IDENTITY CASCADE`);
  const values = SEATS.map((s, i) => `($${i * 3 + 1},$${i * 3 + 2},$${i * 3 + 3})`).join(",");
  await sql(
    `INSERT INTO "Seat"("id","tableNumber","seatNumber") VALUES ${values}`,
    SEATS.flatMap((s) => [s.id, s.tableNumber, s.seatNumber]),
  );
  await sql(`INSERT INTO "EventSettings"("id","state","noMalePairs","updatedAt") VALUES (1,$1,false,now())`, [state]);
  await sql(`INSERT INTO "Admin"("telegramId") VALUES ($1)`, [E2E.adminId]);
}

export function initData(
  userId: number,
  { token = E2E.botToken, ageSeconds = 30, first = "Тест", last = "Тестов", startParam = "", username = "" } = {},
) {
  const params: Record<string, string> = {
    auth_date: String(Math.floor(Date.now() / 1000) - ageSeconds),
    query_id: "AAE",
    user: JSON.stringify({ id: userId, first_name: first, last_name: last, ...(username && { username }) }),
  };
  if (startParam) params.start_param = startParam;
  params.hash = signInitData(params, token);
  return new URLSearchParams(params).toString();
}

export const tma = (userId: number, username = "") => ({ Authorization: `tma ${initData(userId, { username })}` });

/** Вход админа на сайт без UI: создать запрос, подтвердить его в БД, забрать cookie. */
export async function adminLogin(request: APIRequestContext, telegramId = E2E.adminId) {
  // у каждого входа свой адрес: иначе весь набор упирается в лимит «20 входов в минуту»
  const ip = `10.0.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
  const { nonce } = await (await request.post("/api/admin/login/start", { headers: { "x-forwarded-for": ip } })).json();
  await sql(`UPDATE "LoginRequest" SET "telegramId"=$1 WHERE id=$2`, [telegramId, nonce]);
  return (await request.post("/api/admin/login/poll", { data: { nonce } })).json();
}

/** Сообщение «от Telegram» в вебхук бота. */
export function botUpdate(request: APIRequestContext, update: unknown, secret = webhookSecret(E2E.sessionSecret)) {
  return request.post("/api/telegram/webhook", { data: update, headers: { "X-Telegram-Bot-Api-Secret-Token": secret } });
}

/** Открыть Mini App так, как это делает Telegram: initData в hash-параметре. */
export async function openMiniApp(page: Page, userId: number, opts?: Parameters<typeof initData>[1]) {
  await page.route("https://telegram.org/**", (r) => r.fulfill({ body: "", contentType: "text/javascript" }));
  const start = opts?.startParam ? `&tgWebAppStartParam=${opts.startParam}` : "";
  await page.goto(`/#tgWebAppData=${encodeURIComponent(initData(userId, opts))}${start}`);
}

/** Открыть вкладку «Рассадка». Режим 2D выбран заранее: 3D проверяется отдельным тестом. */
export async function openSeating(page: Page, userId: number, opts?: Parameters<typeof initData>[1] & { mode?: "2d" | "3d" }) {
  await page.addInitScript((mode) => localStorage.setItem("hallMode", mode), opts?.mode ?? "2d");
  await openMiniApp(page, userId, opts);
  await openTab(page, "Рассадка");
}

/** Нажать раздел в нижней панели; если его там нет (админка), открыть через меню. */
export async function openTab(page: Page, name: string) {
  const dock = page.getByRole("navigation", { name: "Разделы" });
  await dock.waitFor();
  const button = dock.getByRole("button", { name });
  if (await button.count()) return button.click();
  await page.getByRole("button", { name: "Меню" }).click();
  await page.getByRole("dialog", { name: "Меню" }).getByRole("button", { name }).click();
  await page.getByRole("dialog", { name: "Меню" }).waitFor({ state: "detached" });
}

const MAP = "svg[aria-label='Схема зала']";

/** Тап по точке схемы в координатах зала. */
export async function tapHall(page: Page, x: number, y: number) {
  const svg = page.locator(MAP);
  const box = (await svg.boundingBox())!;
  const [vx, vy, vw, vh] = (await svg.getAttribute("viewBox"))!.split(" ").map(Number);
  const px = box.x + ((x - vx) / vw) * box.width;
  const py = box.y + ((y - vy) / vh) * box.height;
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) await page.touchscreen.tap(px, py);
  else await page.mouse.click(px, py);
}

export async function viewBoxWidth(page: Page) {
  return Number((await page.locator(MAP).getAttribute("viewBox"))!.split(" ")[2]);
}

/** Приблизить стол и нажать на стул. */
export async function pickSeat(page: Page, seatId: string) {
  const seat = SEATS.find((s) => s.id === seatId)!;
  const table = TABLES.find((t) => t.number === seat.tableNumber)!;
  await tapHall(page, table.x, table.y);
  await expect.poll(() => viewBoxWidth(page)).toBeLessThan(600);
  await page.waitForTimeout(300); // окончание анимации приближения
  await tapHall(page, seat.x, seat.y);
}

/** Место уже выбрано: «Зарезервировать», имя с фамилией, «Подтвердить». */
export async function reserve(page: Page, first = "Андрей", last = "Новиков") {
  await page.getByRole("button", { name: "Зарезервировать" }).click();
  await page.getByLabel("Имя").fill(first);
  await page.getByLabel("Фамилия").fill(last);
  await page.getByRole("button", { name: "Подтвердить" }).click();
}

/** «Войти в зал» → меню: кем идём, ник → «Войти». Ник подставлен из Telegram, менять его не обязательно. */
export async function enterHall(page: Page, who: "Парень" | "Девушка" | null = "Парень", nick?: string) {
  await page.getByRole("button", { name: "Войти в зал" }).click();
  const menu = page.getByRole("dialog", { name: "Вход в зал" });
  if (who) await menu.getByRole("radio", { name: who }).click();
  if (nick) await menu.getByLabel("Ваш ник").fill(nick);
  await menu.getByRole("button", { name: "Войти", exact: true }).click();
  await menu.waitFor({ state: "detached", timeout: 60_000 }); // без видеокарты зал готовится долго
}

/** Держать клавиши, пока не появится нужное. */
export async function holdUntil(page: Page, keys: string[], seen: Locator, timeout = 40_000) {
  for (const k of keys) await page.keyboard.down(k);
  await seen.waitFor({ timeout }).finally(async () => {
    for (const k of keys) await page.keyboard.up(k);
  });
}

/** Держать клавиши столько кадров: без видеокарты за секунду их бывает и семь, и два, а шаг человека считается по кадрам. */
export async function holdFrames(page: Page, keys: string[], frames: number) {
  for (const k of keys) await page.keyboard.down(k);
  await page.evaluate((n) => new Promise<void>((done) => {
    let left = n;
    requestAnimationFrame(function next() {
      if (left--) requestAnimationFrame(next);
      else done();
    });
  }), frames);
  for (const k of keys) await page.keyboard.up(k);
}

/** Прогулка начнётся в другом месте зала: дойти туда без видеокарты слишком долго. Вызывать до открытия приложения. */
export async function startAt(page: Page, x: number, z: number, { feet = WALK_START.feet, yaw = 0 } = {}) {
  await page.route("**/_next/static/chunks/*.js", async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replaceAll(`{x:${WALK_START.x},z:${WALK_START.z},feet:${WALK_START.feet}}`, `{x:${x},z:${z},feet:${feet}}`);
    await route.fulfill({ response, body: yaw ? body.replaceAll("yaw:0,pitch:-.08,pace:0", `yaw:${yaw},pitch:-.08,pace:0`) : body });
  });
}
