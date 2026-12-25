import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { E2E } from "./env";
import { adminLogin, enterHall, holdFrames, holdUntil, openSeating, resetDb, sql, startAt, tma } from "./helpers";
import { MELODIES, roundsOf } from "../src/lib/game/melodies";
import { QUESTIONS } from "../src/lib/game/questions";
import { BEFORE_FINAL } from "../src/lib/game/rules";
import { EVENTS, PUZZLE } from "../src/lib/game/scripture";

const save = (request: APIRequestContext, id: number, nick: string, hero = "a") => request.post("/api/game", { headers: tma(id), data: { nick, hero } });
const ready = (page: Page) => expect(page.locator("[data-phase=ready]")).toBeVisible({ timeout: 40_000 });

test.beforeEach(() => resetDb("OPEN"));

test("меню перед залом: кто вы, ник, занятый ник, вход и смена ника", async ({ page, request }) => {
  test.setTimeout(120_000);
  expect((await save(request, 305, "Мария")).ok()).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openSeating(page, 301, { mode: "3d", first: "Мария" });
  await ready(page);
  await page.getByRole("button", { name: "Войти в зал" }).click();
  const menu = page.getByRole("dialog", { name: "Вход в зал" });
  const enter = menu.getByRole("button", { name: "Войти", exact: true });
  const nick = menu.getByLabel("Ваш ник");
  // имя из Telegram занято: сразу предложен свободный ник; пол никто не угадывает
  await expect(nick).toHaveValue("Мария 2");
  await expect(menu.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(enter).toBeDisabled();
  await menu.getByRole("radio", { name: "Девушка" }).click();
  await expect(menu.getByRole("group", { name: "Внешность" }).getByRole("button")).toHaveCount(3);
  await menu.getByRole("button", { name: "Девушка, синий свитер" }).click();

  await nick.fill("мария");
  await enter.click();
  await expect(menu.getByRole("alert")).toContainText("Такой ник уже есть");
  await nick.fill("!");
  await enter.click();
  await expect(menu.getByRole("alert")).toContainText("Ник: от");
  await nick.fill("Снежинка");
  await enter.click();
  await expect(menu).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByRole("application", { name: "Прогулка по залу" })).toBeVisible();
  await expect(page.getByRole("status", { name: "Награды" })).toContainText("+10");
  expect(await sql(`SELECT "nick","hero","xp" FROM "Player" WHERE "telegramId"=301`)).toEqual([{ nick: "Снежинка", hero: "f", xp: 10 }]);

  // с прогулки: задания, викторина, рейтинг и смена ника
  await page.getByRole("button", { name: "Задания. Уровень 1" }).click();
  const panel = page.getByRole("dialog", { name: "Задания и рейтинг" });
  await expect(panel.getByText("Зажгите ёлку")).toBeVisible();
  await panel.getByRole("button", { name: "Изменить" }).click();
  await nick.fill("Метель");
  await menu.getByRole("button", { name: "Готово" }).click();
  await expect(menu).toHaveCount(0);
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(page.getByRole("application", { name: "Прогулка по залу" })).toHaveCount(0);

  // второй раз меню помнит и персонажа, и ник
  await page.getByRole("button", { name: "Войти в зал" }).click();
  await expect(nick).toHaveValue("Метель");
  await expect(menu.getByRole("button", { name: "Девушка, синий свитер" })).toHaveAttribute("aria-pressed", "true");
  await menu.getByRole("button", { name: "Закрыть" }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.getByText("Нажмите на стол")).toBeVisible();
});

test("стих у кафедры: подойти, собрать, получить опыт один раз", async ({ browser }) => {
  test.setTimeout(150_000);
  // маленький экран: без видеокарты кадры идут чаще и человек доходит быстрее
  const page = await (await browser.newContext({ baseURL: E2E.baseURL, viewport: { width: 360, height: 300 }, reducedMotion: "reduce" })).newPage();
  await openSeating(page, 301, { mode: "3d" });
  await ready(page);
  await enterHall(page);
  // прямо по проходу до сцены, потом вдоль неё к кафедре
  await holdFrames(page, ["ShiftLeft", "KeyW"], 75);
  const verse = page.getByRole("button", { name: "Собрать стих" });
  await holdUntil(page, ["KeyA"], verse, 60_000);
  await verse.click();
  const box = page.getByRole("dialog", { name: "Соберите стих" });
  for (const word of PUZZLE.words) await box.getByRole("button", { name: word, exact: true }).click();
  await expect(box.getByText("Без ошибок")).toBeVisible();
  await expect(page.getByRole("status", { name: "Награды" })).toContainText("+40");
  await box.getByRole("button", { name: "Готово" }).click();
  await expect(box).toHaveCount(0);
  expect(await sql(`SELECT "xp" FROM "PlayerAward" WHERE "key"='deed:verse'`)).toEqual([{ xp: 40 }]);
  await page.context().close();
});

for (const [name, x, z, button, act] of [
  ["Библия", 4.2, -3.5, "Читать", async (page: Page) => {
    const book = page.getByRole("dialog", { name: "Библия" });
    await book.getByRole("button", { name: "Дальше" }).click();
    while (await book.getByRole("button", { name: "Дальше" }).count()) await book.getByRole("button", { name: "Дальше" }).click();
    await book.getByRole("button", { name: "Прочитано" }).click();
    return "bible";
  }],
  ["события по порядку", 6.15, -5.6, "События", async (page: Page) => {
    const box = page.getByRole("dialog", { name: "События по порядку" });
    for (const e of EVENTS) await box.getByRole("button", { name: e.text, exact: true }).click();
    await box.getByRole("button", { name: "Готово" }).click();
    return "order";
  }],
  ["рояль", -3.5, -2.7, "Играть", async (page: Page) => {
    const box = page.getByRole("dialog", { name: "Рояль" });
    const [melody, status] = [MELODIES[0], box.getByRole("status")];
    await box.getByRole("button", { name: "Послушать" }).click();
    for (const [i, n] of roundsOf(melody).entries()) {
      await expect(status).toContainText(`Ваша очередь: ${n}`, { timeout: 30_000 });
      // не та нота ничего не отнимает
      if (!i) await box.locator("[data-note='61']").click();
      if (!i) await expect(status).toContainText("Не та нота");
      for (const [note] of melody.notes.slice(0, n)) await box.locator(`[data-note='${note}']`).click({ position: { x: 4, y: 130 } });
    }
    await expect(status).toContainText("Получилось");
    return "piano";
  }],
  ["звезда над яслями", 0, -4.4, "Повесить звезду", async (page: Page) => {
    await expect(page.getByRole("dialog", { name: "Звезда" })).toContainText("Церковь готова", { timeout: 20_000 });
    return "final";
  }],
] as const)
  test(`история: ${name}`, async ({ page, request }) => {
    test.setTimeout(120_000);
    if (button === "Повесить звезду") {
      await save(request, 301, "Андрей");
      for (const d of BEFORE_FINAL) await sql(`INSERT INTO "PlayerAward" ("telegramId","key","xp") VALUES (301,$1,10)`, [`deed:${d}`]);
    }
    await startAt(page, x, z);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openSeating(page, 301, { mode: "3d" });
    await ready(page);
    await enterHall(page);
    await page.getByRole("button", { name: button, exact: true }).click();
    const deed = await act(page);
    await expect.poll(() => sql(`SELECT 1 AS ok FROM "PlayerAward" WHERE "key"=$1`, [`deed:${deed}`]), { timeout: 10_000 }).toEqual([{ ok: 1 }]);
  });

test("поручение: взять из списка, отложить, взять снова и выполнить по шагам", async ({ page, request }) => {
  test.setTimeout(120_000);
  await save(request, 301, "Андрей");
  await startAt(page, -1.9, -3.4);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openSeating(page, 301, { mode: "3d" });
  await ready(page);
  await enterHall(page, null);
  const strip = page.getByRole("group", { name: "Поручение: Проверьте микрофоны" });
  const take = async () => {
    await page.getByRole("button", { name: /^Задания/ }).click();
    const panel = page.getByRole("dialog", { name: "Задания и рейтинг" });
    await panel.getByRole("button", { name: "Помощь в церкви: показать все" }).click();
    await panel.getByRole("button", { name: "Начать: Проверьте микрофоны" }).click();
    await expect(strip).toContainText("0 из 2");
  };
  await take();
  await page.getByRole("button", { name: "Отложить поручение" }).click();
  await expect(strip).toBeHidden();
  await take();
  const act = page.getByRole("button", { name: "Раз, два, три", exact: true });
  await act.click();
  await expect(strip).toContainText("1 из 2");
  await expect(act).toBeHidden();
  await holdUntil(page, ["KeyD"], act);
  await act.click();
  await expect(strip).toBeHidden();
  await expect.poll(() => sql(`SELECT "xp" FROM "PlayerAward" WHERE "key"='deed:mics'`), { timeout: 10_000 }).toEqual([{ xp: 20 }]);
});

test("викторина и рейтинг открываются прямо из меню", async ({ page, request }) => {
  await save(request, 301, "Андрей");
  await save(request, 305, "Звезда", "d");
  await request.post("/api/game/deed", { headers: tma(305), data: { what: "manger" } });
  await openSeating(page, 301, { mode: "3d" });
  await ready(page);
  await page.getByRole("button", { name: "Войти в зал" }).click();
  await page.getByRole("dialog", { name: "Вход в зал" }).getByRole("button", { name: "Задания" }).click();
  const panel = page.getByRole("dialog", { name: "Задания и рейтинг" });
  await panel.getByRole("tab", { name: "Викторина" }).click();
  const text = await panel.getByRole("heading", { level: 3 }).innerText();
  const question = QUESTIONS.find((q) => q.text === text)!;
  await panel.getByRole("button", { name: question.options[0], exact: true }).click();
  await expect(panel.getByRole("status")).toContainText("Верно!");
  await panel.getByRole("button", { name: "Следующий вопрос" }).click();
  await expect(panel.getByRole("heading", { level: 3 })).not.toHaveText(text);

  await panel.getByRole("tab", { name: "Рейтинг" }).click();
  await expect(panel.getByText("Вы на 2 месте")).toBeVisible();
  await expect(panel.getByText("Впереди Звезда")).toBeVisible();
  await panel.getByRole("button", { name: /Звезда/ }).click();
  const card = page.getByRole("dialog", { name: "Игрок" });
  await expect(card.getByText("Место в рейтинге: 1")).toBeVisible();
  await card.getByRole("button", { name: "Закрыть" }).click();
  await panel.getByRole("button", { name: "Закрыть" }).click();
  await expect(page.getByRole("dialog", { name: "Вход в зал" })).toBeVisible();
});

test("организатор: видит игроков, награждает, сбрасывает ник и закрывает вход", async ({ page, request }) => {
  await save(request, 301, "Плохой ник");
  page.on("dialog", (d) => d.accept());
  await page.route("https://telegram.org/**", (r) => r.fulfill({ body: "", contentType: "text/javascript" }));
  await adminLogin(page.request);
  await page.goto("/admin");
  await page.getByRole("button", { name: "Меню" }).click();
  await page.getByRole("dialog", { name: "Меню" }).getByRole("button", { name: "Игра" }).click();
  await expect(page.getByRole("heading", { name: "Игра", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: /Плохой ник/ }).click();
  await page.getByRole("button", { name: "Наградить: 50 опыта" }).click();
  await expect.poll(() => sql(`SELECT "xp" FROM "Player"`)).toEqual([{ xp: 60 }]);
  await page.getByRole("button", { name: "Сбросить ник" }).click();
  await expect(page.getByRole("dialog", { name: "Гость" })).toBeVisible();
  await page.getByRole("button", { name: "Закрыть вход" }).click();
  await expect(page.getByRole("button", { name: "Открыть вход" })).toBeVisible();
  // закрыто и для меню, и для общей прогулки, а рассадка работает
  expect((await save(request, 301, "Другой")).status()).toBe(403);
  expect((await request.get("/api/online", { headers: tma(301) })).status()).toBe(403);
  expect((await request.get("/api/seats", { headers: tma(301) })).ok()).toBe(true);
  // игроков видит только организатор
  expect((await request.get("/api/admin/players")).status()).toBe(401);
});
