import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { E2E } from "./env";
import { adminLogin, enterHall, holdFrames, holdUntil, openSeating, resetDb, sql, startAt, tma } from "./helpers";
import { MELODIES, roundsOf } from "../src/lib/game/melodies";
import { QUESTIONS } from "../src/lib/game/questions";
import { BEFORE_FINAL } from "../src/lib/game/rules";
import { BACKDROPS, LINES, REEL, SCENES, TRIM } from "../src/lib/game/studio";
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
  // от начала прохода за счёт кадров доходили не всегда: чем быстрее кадры, тем короче путь
  await startAt(page, 1.6, -1.8);
  await openSeating(page, 301, { mode: "3d" });
  await ready(page);
  await enterHall(page);
  // шаг на сцену, потом вдоль неё к кафедре
  await holdFrames(page, ["KeyW"], 15);
  const verse = page.getByRole("button", { name: "Собрать стих" });
  // короткими шагами: на ходу кнопка мелькает, пока человек проходит мимо кафедры, и её можно не застать
  for (let i = 0; i < 100 && !(await verse.isVisible()); i++) await holdFrames(page, ["KeyA"], 2);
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

/** Студия на нижнем этаже: войти, когда её модель уже пришла */
async function enterStudio(page: Page, x: number, z: number, yaw: number, feet = -2.7, part = "rooms_cellar") {
  await startAt(page, x, z, { feet, yaw });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openSeating(page, 301, { mode: "3d" });
  await ready(page);
  const cellar = page.waitForResponse((r) => r.url().includes(part), { timeout: 60_000 });
  await page.getByRole("button", { name: "Войти в зал" }).click();
  const menu = page.getByRole("dialog", { name: "Вход в зал" });
  await menu.getByRole("radio", { name: "Парень" }).click();
  await (await cellar).finished();
  await page.waitForTimeout(4000); // модель разбирается и встаёт на место
  await menu.getByRole("button", { name: "Войти", exact: true }).click();
  await menu.waitFor({ state: "detached", timeout: 60_000 });
}
const shot = (page: Page, name: string) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const begin = async (page: Page, title: string) => {
  await page.getByRole("button", { name: /^Задания/ }).click();
  const panel = page.getByRole("dialog", { name: "Задания и рейтинг" });
  await panel.getByRole("button", { name: `Начать: ${title}` }).click();
  await page.getByRole("button", { name: "Поговорить", exact: true }).click({ timeout: 60_000 });
};
const awarded = (deed: string) => expect.poll(() => sql(`SELECT 1 AS ok FROM "PlayerAward" WHERE "key"=$1`, [`deed:${deed}`]), { timeout: 10_000 }).toEqual([{ ok: 1 }]);

test("камера студии: взять, снять, посмотреть в инвентаре и вернуть", async ({ page }) => {
  test.setTimeout(150_000);
  await enterStudio(page, -2.9, 10.7, Math.PI / 2);
  await page.getByRole("button", { name: "Взять камеру" }).click({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Вернуть камеру" })).toBeVisible();
  await shot(page, "hand");
  await page.keyboard.press("KeyV");
  await expect(page.getByRole("status", { name: "Камера готова" })).toBeVisible();
  await page.getByRole("button", { name: "Начать запись" }).click();
  await expect(page.getByRole("status", { name: "Идёт запись" })).toBeVisible();
  await page.waitForTimeout(3000);
  await shot(page, "finder");
  await page.getByRole("button", { name: "Остановить запись" }).click();
  await page.getByRole("button", { name: "Убрать камеру от глаз" }).click();
  await page.getByRole("button", { name: "Действия", exact: true }).click();
  await page.getByRole("dialog", { name: "Действия" }).getByRole("button", { name: "Инвентарь" }).click();
  const bag = page.getByRole("dialog", { name: "Инвентарь" });
  await expect(bag.getByText("1 из 5")).toBeVisible();
  await shot(page, "bag");
  // запись не пустая: на ней видно комнату
  expect(await bag.locator("canvas").evaluate((c: HTMLCanvasElement) => new Set(c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data).size)).toBeGreaterThan(40);
  await bag.getByRole("button", { name: "Вернуть камеру в студию" }).click();
  await expect(bag.getByText("Возьмите в студии Эдика")).toBeVisible();
  await bag.getByRole("button", { name: "Удалить запись 1" }).click();
  await expect(bag.getByText("0 из 5")).toBeVisible();
});

test("Эдик: смонтировать ролик", async ({ page }) => {
  test.setTimeout(150_000);
  await enterStudio(page, -2.4, 11.3, Math.PI);
  await begin(page, "Смонтируйте ролик");
  await page.getByRole("button", { name: "Монтировать" }).click();
  const w = page.getByRole("dialog", { name: "Монтаж" });
  await w.getByRole("button", { name: /^Ботинки/ }).click(); // брак в ролик не идёт
  await expect(w.getByRole("listitem", { name: "Место 1" })).toBeVisible();
  await shot(page, "montage");
  for (const s of REEL) await w.getByRole("button", { name: new RegExp(`^${s.title}`) }).click();
  const build = w.getByRole("button", { name: "Собрать ролик" });
  await expect(build).toBeDisabled();
  await w.getByLabel("Где кончается музыка").fill(String(TRIM.goal));
  await shot(page, "music");
  await build.click();
  await expect(page.getByRole("dialog", { name: "Монтаж" }).getByText("Премьера!")).toBeVisible();
  await awarded("montage");
});

test("Эдик: сценка без микрофона и зелёный фон", async ({ page }) => {
  test.setTimeout(170_000);
  await enterStudio(page, -2.5, 12.1, Math.PI);
  await begin(page, "Запишите сценку");
  await page.getByRole("button", { name: "К микрофону" }).click();
  const w = page.getByRole("dialog", { name: "Сценка" });
  for (const [i] of LINES.entries()) {
    await expect(w.getByText(`Реплика ${i + 1} из ${LINES.length}`)).toBeVisible({ timeout: 15_000 });
    if (i === 1) await shot(page, "script");
    await w.getByRole("button", { name: "Повторить в микрофон" }).click();
  }
  await expect(w.getByText("Снято!")).toBeVisible({ timeout: 15_000 });
  await awarded("script");
  await w.getByRole("button", { name: "Готово" }).click();

  await begin(page, "Снимитесь на зелёном фоне");
  await page.getByRole("button", { name: "Встать в кадр" }).click();
  const c = page.getByRole("dialog", { name: "Зелёный фон" });
  await c.getByRole("button", { name: "Дно моря" }).click();
  await expect(c.getByText("Не то место")).toBeVisible();
  for (const s of SCENES) {
    await c.getByRole("button", { name: BACKDROPS[s.back] }).click();
    await shot(page, `chroma-${s.back}`);
    await c.getByRole("button", { name: "Снято, дальше" }).click();
  }
  await awarded("chroma");
});

test("из зала можно выйти, даже если коридор загрузился не с первого раза", async ({ page }) => {
  test.setTimeout(150_000);
  let asked = 0;
  await page.route("**/models/corridor.glb*", async (route) => {
    // под меню сеть «лежит», на прогулке оживает
    if (++asked === 1 || !(await page.getByRole("application", { name: "Прогулка по залу" }).isVisible())) await route.abort();
    else await route.continue();
  });
  await startAt(page, -4.65, 6.6, { yaw: Math.PI });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openSeating(page, 301, { mode: "3d" });
  await ready(page);
  await enterHall(page);
  await expect(page.getByText("Коридор ещё загружается")).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => asked, { timeout: 30_000 }).toBeGreaterThan(1);
  await page.waitForTimeout(6000); // модель разбирается и встаёт на место
  // за проёмом коридор, в его конце двери на лестницу и на улицу
  await holdUntil(page, ["KeyW"], page.getByRole("button", { name: /^(Открыть|Закрыть)/ }), 60_000);
});

test("фото на память: снять себя у фотозоны, снимок уходит в чат с ботом и задание засчитано", async ({ page, isMobile }) => {
  test.setTimeout(150_000);
  await enterStudio(page, -4.7, 11.76, Math.PI / 2, 0, "corridor");
  await page.getByRole("button", { name: "Фото", exact: true }).click({ timeout: 60_000 });
  const camera = page.getByRole("group", { name: "Фотокамера" });
  await expect(camera).toBeVisible();
  await page.waitForTimeout(1500);
  await shot(page, "photo-mode");
  const sent = page.waitForRequest((r) => r.url().endsWith("/api/game/photo"));
  await camera.getByRole("button", { name: "Сделать фото" }).click();
  const image = (await sent).postDataBuffer();
  if (image) expect([...image.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  const preview = page.getByRole("dialog", { name: "Снимок" });
  await expect(preview.getByText("Готово! Фото в вашем чате с ботом")).toBeVisible();
  const size = await preview.getByAltText("Ваш снимок").evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight]);
  expect(size).toEqual(isMobile ? [1080, 1440] : [1440, 1080]);
  await shot(page, "photo-preview");
  await awarded("photo");
  await preview.getByRole("button", { name: "Снять ещё" }).click();
  await camera.getByRole("button", { name: "Снимать зал" }).click();
  await expect(camera.getByRole("button", { name: "Снимать себя" })).toBeVisible();
  await camera.getByRole("button", { name: "Закрыть фотокамеру" }).click();
  await expect(camera).toBeHidden();
});

test("персонажа играет живой человек: выдать в админке, войти в образе, остальные видят его вместо бота", async ({ page: admin, browser }) => {
  test.setTimeout(170_000);
  await admin.route("https://telegram.org/**", (r) => r.fulfill({ body: "", contentType: "text/javascript" }));
  expect((await admin.request.post("/api/admin/npcs", { data: { npc: "edik", username: "actor_one" } })).status()).toBe(401);
  await adminLogin(admin.request);
  await admin.goto("/admin");
  await admin.getByRole("button", { name: "Меню" }).click();
  await admin.getByRole("dialog", { name: "Меню" }).getByRole("button", { name: "Игра" }).click();
  await admin.getByRole("button", { name: /^Эдик/ }).click();
  const sheet = admin.getByRole("dialog", { name: "Эдик" });
  await shot(admin, "npc-admin");
  await sheet.getByLabel("Username человека").fill("@Actor_One");
  await sheet.getByRole("button", { name: "Выдать" }).click();
  await expect(admin.getByRole("button", { name: /^Эдик @actor_one/ })).toContainText("Играет человек");

  const open = async (id: number, username: string) => {
    const page = await (await browser.newContext({ baseURL: E2E.baseURL, viewport: { width: 390, height: 700 }, reducedMotion: "reduce" })).newPage();
    await openSeating(page, id, { mode: "3d", username });
    await ready(page);
    return page;
  };
  const [actor, guest] = await Promise.all([open(301, "Actor_One"), open(302, "guest_one")]);
  const join = async (page: Page, nick: string, look?: "Парень") => {
    await page.getByRole("button", { name: "Войти в зал" }).click();
    const menu = page.getByRole("dialog", { name: "Вход в зал" });
    if (look) await menu.getByRole("radio", { name: look }).click();
    else await expect(menu.getByText("Вы играете: Эдик")).toBeVisible();
    await menu.getByLabel("Ваш ник").fill(nick);
    if (!look) await shot(page, "npc-menu");
    await menu.getByRole("button", { name: "Войти", exact: true }).click();
    await menu.waitFor({ state: "detached", timeout: 60_000 });
  };
  await Promise.all([join(actor, "Снежинка"), join(guest, "Метель", "Парень")]);
  await guest.getByRole("button", { name: "Людей в зале: 2" }).click({ timeout: 30_000 });
  const list = guest.getByRole("dialog", { name: "Кто в зале" });
  await expect(list).toContainText("Эдик · Снежинка");
  await list.getByRole("button", { name: /Эдик/ }).click();
  await expect(guest.getByRole("dialog", { name: "Игрок" })).toContainText("Снежинка");
  await guest.getByRole("dialog", { name: "Игрок" }).getByRole("button", { name: "Закрыть" }).click();
  await list.getByRole("button", { name: "Закрыть" }).click();
  // Эдик теперь стоит у входа, а не в студии: поручение берут у человека
  await begin(guest, "Смонтируйте ролик");
  await expect(guest.getByRole("button", { name: "Поговорить", exact: true })).toHaveCount(0);
  await holdFrames(actor, ["KeyW"], 12);
  await guest.waitForTimeout(1500);
  await shot(guest, "npc-seen");
  await actor.keyboard.press("KeyV");
  await actor.waitForTimeout(1500);
  await shot(actor, "npc-self");
  await actor.context().close();
  await expect(guest.getByLabel("Людей в зале: 1")).toBeVisible({ timeout: 20_000 });
  await guest.context().close();
});

test("Рождественский сад: дрова в костёр", async ({ page }) => {
  test.setTimeout(170_000);
  await enterStudio(page, -25.7, 48.2, -1.28, -0.27, "rooms_yard"); // двор приходит после сада
  await page.getByRole("button", { name: /^Задания/ }).click();
  await page.getByRole("dialog", { name: "Задания и рейтинг" }).getByRole("button", { name: "Начать: Поддержите костёр" }).click();
  await page.getByRole("button", { name: "Взять дрова" }).click({ timeout: 60_000 });
  await holdUntil(page, ["KeyW"], page.getByRole("button", { name: "Подбросить" }));
  await page.getByRole("button", { name: "Подбросить" }).click();
  await awarded("gfire");
});
