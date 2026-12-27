import { createHash } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { E2E } from "./env";
import { adminLogin, botUpdate, enterHall, openMiniApp, openSeating, openTab, resetDb, sql, tma } from "./helpers";

/** Кнопки и сообщения прогулки, которые наехали друг на друга или вышли за экран, — на разных телефонах, с шапкой Telegram */
async function crossed(page: Page) {
  const size = page.viewportSize()!;
  const bad: string[] = [];
  for (const [width, height] of [[844, 390], [740, 360], [667, 375], [568, 320], [390, 664], [360, 640], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate((side) => {
      document.documentElement.style.setProperty("--tg-content-safe-area-inset-top", "46px");
      document.documentElement.style.setProperty("--tg-safe-area-inset-left", side);
      document.documentElement.style.setProperty("--tg-safe-area-inset-right", side);
    }, width > 800 ? "47px" : "0px");
    const look = () => page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLElement>("button, [role=status], [role=log], [aria-label='Прогулка по залу'] > .group")]
        .filter((e) => e.checkVisibility({ visibilityProperty: true }) && !e.closest("[inert]") && e.getBoundingClientRect().width && e.getBoundingClientRect().height)
        .map((e) => ({ name: e.getAttribute("aria-label") ?? e.textContent ?? "джойстик", r: e.getBoundingClientRect() }));
      const out = all.filter(({ r }) => r.left < 0 || r.top < 46 || r.right > innerWidth || r.bottom > innerHeight).map((e) => `${e.name} за краем (${[e.r.left, e.r.top, e.r.right, e.r.bottom].map(Math.round)} из ${innerWidth}×${innerHeight})`);
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
        if (a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom && b.r.top < a.r.bottom) out.push(`${a.name} × ${b.name}`);
      }));
      return all.length < 8 ? [...out, `видно только ${all.length}`] : out;
    });
    // без видеокарты новые размеры применяются не сразу: ждём, пока раскладка установится
    let found = await look();
    for (let i = 0; i < 12 && found.length; i++) {
      await page.waitForTimeout(500);
      found = await look();
    }
    bad.push(...found.map((f) => `${width}×${height}: ${f}`));
  }
  await page.evaluate(() => document.documentElement.removeAttribute("style"));
  await page.setViewportSize(size);
  return bad;
}

test.beforeEach(async () => {
  await resetDb("OPEN");
  await sql(`INSERT INTO "Participant"("id","fullName","username","telegramId","link","registration","game","updatedAt") VALUES
    (1,'Андрей Новиков','andrey_n',301,'LINKED','CONFIRMED','PARTICIPATING',now()),
    (2,'Мария Смирнова','maria_s',NULL,'UNLINKED','CONFIRMED','PARTICIPATING',now()),
    (3,'Пётр Ожидающий','petr_o',303,'LINKED','PENDING','PENDING',now())`);
});

const publish = async () => {
  await sql(`INSERT INTO "SecretFriendRound"("id","status","publishedAt") VALUES (1,'PUBLISHED',now())`);
  await sql(`INSERT INTO "SecretFriendAssignment"("roundId","giverId","receiverId") VALUES (1,1,2),(1,2,1)`);
};

test("три раздела; до публикации — ожидание, после — подарок открывается и имя сохраняется", async ({ page }) => {
  await openMiniApp(page, 301);
  await expect(page.getByRole("navigation", { name: "Разделы" }).getByRole("button")).toHaveCount(3);
  await openTab(page, "Тайный друг");
  await expect(page.getByText("Скоро узнаете имя")).toBeVisible();
  await expect(page.getByRole("button", { name: "Открыть подарок" })).toHaveCount(0);

  await publish();
  await page.reload();
  await openTab(page, "Тайный друг");
  await expect(page.getByText("Мария Смирнова")).toHaveCount(0);
  await page.getByRole("button", { name: "Открыть подарок" }).click();
  await expect(page.getByTestId("recipient")).toHaveText("Мария Смирнова");
  await expect(page.getByText("@maria_s")).toBeVisible();
  await page.evaluate(() => {
    window.open = (url) => ((document.title = String(url)), null);
  });
  await page.getByRole("button", { name: "Открыть профиль" }).click();
  await expect(page).toHaveTitle("https://t.me/maria_s");

  await page.reload();
  await openTab(page, "Тайный друг");
  await page.getByRole("button", { name: "Посмотреть имя" }).click();
  await expect(page.getByTestId("recipient")).toHaveText("Мария Смирнова");
});

test("проба: в списках только администраторы, подарок открывается у проверяющего", async ({ page, request }) => {
  await sql(`INSERT INTO "AdminInvite"("username","role") VALUES ('second_admin','ADMIN')`);
  expect((await request.post("/api/admin/friend", { headers: tma(301), data: { action: "trial", giver: "301", receiver: "@second_admin" } })).status()).toBe(401);
  await openMiniApp(page, E2E.adminId, { startParam: "admin" });
  await openTab(page, "Тайный друг");
  await expect(page.getByLabel("Кто проверяет").getByRole("option")).toHaveText([/\(вы\)$/]);
  await expect(page.getByLabel("Кто ему попадётся").getByRole("option")).toHaveText(["Кто ему попадётся", "@second_admin"]);
  await page.getByLabel("Кто ему попадётся").selectOption("@second_admin");
  await page.getByRole("button", { name: "Запустить пробу" }).click();
  await expect(page.getByText("Подарок ждёт в приложении")).toBeVisible();

  await openMiniApp(page, E2E.adminId);
  await openTab(page, "Тайный друг");
  await expect(page.getByText("Это не настоящий Тайный друг")).toBeVisible();
  await page.getByRole("button", { name: "Открыть подарок" }).click();
  await expect(page.getByTestId("recipient")).toHaveText("@second_admin");
  expect(await (await request.get("/api/friend", { headers: tma(301) })).json()).toEqual({ status: "waiting" });
  expect((await request.post("/api/admin/friend", { headers: tma(E2E.adminId), data: { action: "trial_end" } })).status()).toBe(200);
  expect(await (await request.get("/api/friend", { headers: tma(E2E.adminId) })).json()).toEqual({ status: "unknown" });
});

test("чужой результат получить нельзя", async ({ request }) => {
  await publish();
  expect((await request.get("/api/friend")).status()).toBe(401);
  // посторонний и подмена id в запросе
  const stranger = await request.post("/api/friend/open?participantId=1", { headers: tma(999), data: { participantId: 1, telegramId: 301 } });
  expect(await stranger.json()).toEqual({ status: "unknown" });
  expect(await (await request.post("/api/friend/open", { headers: tma(303) })).json()).toEqual({ status: "registration_pending" });
  // имя не уходит на клиент, пока подарок не открыт
  expect(await (await request.get("/api/me", { headers: tma(301) })).text()).not.toContain("Смирнова");
});

test("личная ссылка привязывает аккаунт и пускает без канала; рассадка остаётся закрытой", async ({ page }) => {
  await publish();
  const token = "abcdefghijklmnopqrstuv";
  await sql(`INSERT INTO "Invitation"("participantId","tokenHash","expiresAt") VALUES (2,$1,now()+interval '1 day')`, [createHash("sha256").update(token).digest("hex")]);
  await openMiniApp(page, E2E.outsiderId, { startParam: `inv_${token}`, username: "Maria_S" });
  await openTab(page, "Тайный друг");
  await page.getByRole("button", { name: "Открыть подарок" }).click();
  await expect(page.getByTestId("recipient")).toHaveText("Андрей Новиков");
  await openTab(page, "Рассадка");
  await expect(page.getByText("Рассадка для участников канала")).toBeVisible();
});

test("3D-зал загружается, есть переключение на 2D", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openSeating(page, 301, { mode: "3d" });
  await expect(page.getByLabel("3D-зал").locator("canvas")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "2d" }).click();
  await expect(page.locator("svg[aria-label='Схема зала']")).toBeVisible();
  expect(errors).toEqual([]);
});

test("без WebGL автоматически открывается 2D", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await openMiniApp(page, 301);
  await openTab(page, "Рассадка");
  await expect(page.locator("svg[aria-label='Схема зала']")).toBeVisible();
});

const phase = (page: import("@playwright/test").Page) => page.getByLabel("3D-зал");

test("вступление показывается один раз и пропускается нажатием", async ({ page }) => {
  test.setTimeout(60_000); // зал открывается дважды, без видеокарты это десятки секунд
  await openSeating(page, 301, { mode: "3d" });
  await expect(phase(page)).toHaveAttribute("data-phase", "intro", { timeout: 20_000 });
  await page.getByRole("button", { name: "Пропустить вступление" }).click({ force: true });
  await expect(phase(page)).toHaveAttribute("data-phase", "ready");
  await page.reload();
  await openTab(page, "Рассадка");
  await expect(phase(page)).toHaveAttribute("data-phase", "ready", { timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Пропустить вступление" })).toHaveCount(0);
});

test("вступление не перескакивает, если телефон подвис", async ({ page }) => {
  await openSeating(page, 301, { mode: "3d" });
  await expect(phase(page)).toHaveAttribute("data-phase", "intro", { timeout: 20_000 });
  await page.evaluate(() => {
    const until = performance.now() + 9000;
    while (performance.now() < until);
    return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await expect(phase(page)).toHaveAttribute("data-phase", "intro", { timeout: 1 });
});

test("по залу можно пройтись и вернуться", async ({ page, isMobile }) => {
  test.setTimeout(180_000); // без видеокарты кадр прогулки рисуется до половины секунды, весь путь занимает около двух минут
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openSeating(page, 301, { mode: "3d" });
  await expect(phase(page)).toHaveAttribute("data-phase", "ready", { timeout: 20_000 });
  const canvas = phase(page).locator("canvas");
  // коридор загружается только для прогулки: пока человек в меню
  const corridor = page.waitForResponse((r) => r.url().includes("/models/corridor.glb") && r.ok());
  await enterHall(page);
  await expect(page.getByRole("application", { name: "Прогулка по залу" })).toBeVisible();
  // совет перевернуть телефон — только на телефоне, который держат вертикально
  if (isMobile) await expect(page.getByText("Переверните телефон")).toBeVisible({ timeout: 15_000 });
  else await expect(page.getByText("Переверните телефон")).toBeHidden();
  await corridor;
  await expect(page.getByText("Нажмите на стол")).toHaveCount(0);
  await page.waitForTimeout(1500);
  const before = await canvas.screenshot();
  await page.keyboard.down("KeyD");
  await page.waitForTimeout(1500);
  await page.keyboard.up("KeyD");
  // на программной графике снимок может ждать кадр несколько секунд
  await expect.poll(async () => (await canvas.screenshot()).equals(before), { timeout: 25_000 }).toBe(false);
  // у свободного стула можно сесть и встать; место этим не занимается
  const sit = page.getByRole("button", { name: "Сесть на стул" });
  await page.keyboard.down("KeyA");
  await expect(sit).toBeVisible({ timeout: 20_000 });
  await page.keyboard.up("KeyA");
  expect(await crossed(page)).toEqual([]);
  await sit.click();
  await expect(page.getByRole("button", { name: "Встать" })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("Место этим не занято")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Встать" })).toHaveCount(0, { timeout: 10_000 });
  expect(await sql(`SELECT 1 FROM "Booking"`)).toHaveLength(0);
  // круг действий: всё помещается на любом телефоне
  const actions = page.getByRole("button", { name: "Действия", exact: true });
  const wheel = page.getByRole("dialog", { name: "Действия" });
  await actions.click();
  await expect(wheel.getByRole("button", { name: "Кольцо: купить за 50 звёзд" })).toBeVisible();
  expect(await crossed(page)).toEqual([]);
  // молитва заканчивается первым шагом
  const amen = page.getByRole("button", { name: "Закончить молитву" });
  await wheel.getByRole("button", { name: "Помолиться" }).click();
  await expect(amen).toBeVisible({ timeout: 10_000 });
  await expect(page.locator("[data-eyes=shut]")).toHaveCount(1); // глаза закрыты
  await page.keyboard.down("KeyW");
  await expect(amen).toHaveCount(0, { timeout: 10_000 });
  await expect(page.locator("[data-eyes=open]")).toHaveCount(1);
  await page.keyboard.up("KeyW");
  // на коленях — тоже с закрытыми глазами; встают кнопкой «Аминь»
  await actions.click();
  await wheel.getByRole("button", { name: "На колени" }).click();
  await expect(page.locator("[data-eyes=shut]")).toHaveCount(1, { timeout: 10_000 });
  await amen.click();
  await expect(page.locator("[data-eyes=open]")).toHaveCount(1, { timeout: 10_000 });
  // сразу вид от первого лица, но можно посмотреть на своего персонажа и сменить его
  const eyes = page.getByRole("button", { name: "Смотреть своими глазами" });
  await expect(eyes).toHaveAttribute("aria-pressed", "true");
  await eyes.click();
  await expect(eyes).toHaveAttribute("aria-pressed", "false");
  const other = page.waitForResponse((r) => r.url().includes("/models/person_b.glb") && r.ok());
  await page.getByRole("button", { name: "Задания. Уровень 1" }).click();
  await page.getByRole("button", { name: "Изменить" }).click();
  const menu = page.getByRole("dialog", { name: "Вход в зал" });
  await menu.getByRole("radio", { name: "Девушка" }).click();
  await other;
  await menu.getByRole("button", { name: "Готово" }).click();
  await expect(menu).toHaveCount(0);
  expect(await sql(`SELECT "hero" FROM "Player"`)).toEqual([{ hero: "b" }]);
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(page.getByRole("application", { name: "Прогулка по залу" })).toHaveCount(0);
  await expect(page.getByText("Нажмите на стол")).toBeVisible();
});

test("стартовый экран появляется один раз и не начинается заново", async ({ page }) => {
  await page.addInitScript(() => {
    const seen = new Set<Element>();
    Object.assign(window, { launches: seen });
    new MutationObserver(() => document.querySelectorAll(".launch-zoom").forEach((e) => seen.add(e))).observe(document, { childList: true, subtree: true });
  });
  await openMiniApp(page, 301);
  await expect(page.locator(".launch-zoom")).toHaveCount(0, { timeout: 10_000 });
  expect(await page.evaluate(() => (window as unknown as { launches: Set<Element> }).launches.size)).toBe(1);
});

test("при уменьшенном движении вступления нет", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openSeating(page, 301, { mode: "3d" });
  await expect(phase(page)).toHaveAttribute("data-phase", "ready", { timeout: 20_000 });
  expect(await page.evaluate(() => localStorage.getItem("venueIntro2"))).toBeNull();
});

for (const [name, handler] of [
  ["не найдена", (r: import("@playwright/test").Route) => r.fulfill({ status: 404 })],
  ["повреждена", (r: import("@playwright/test").Route) => r.fulfill({ body: "not a model" })],
  ["грузится слишком долго", () => {}],
] as const) {
  test(`модель ${name}: зал всё равно открывается, место можно выбрать`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/models/*.glb*", handler);
    await openSeating(page, 301, { mode: "3d" });
    await expect(phase(page)).toHaveAttribute("data-phase", "ready", { timeout: 25_000 });
    await expect(page.getByText("Нажмите на стол")).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("музыка включается сама, не прерывается между разделами; выключенная не включается снова", async ({ page }) => {
  await openMiniApp(page, 301);
  const off = page.getByRole("button", { name: "Выключить музыку" });
  const on = page.getByRole("button", { name: "Включить музыку" });
  await openTab(page, "Тайный друг"); // если звук без касания запрещён, хватает этого
  await openTab(page, "Главная");
  await expect(off).toBeVisible();
  await off.click();
  await expect(on).toBeVisible();

  await page.reload();
  await openTab(page, "Тайный друг");
  await openTab(page, "Главная");
  await page.waitForTimeout(1000);
  await expect(on).toBeVisible();
  await on.click();
  await expect(off).toBeVisible();
});

test("звук без касания запрещён: музыка ждёт первого касания, кнопка с первого раза включает", async ({ page }) => {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    let touched = false;
    window.addEventListener("pointerup", () => void (touched = true), true);
    HTMLMediaElement.prototype.play = function () {
      return touched ? play.call(this) : Promise.reject(new DOMException("", "NotAllowedError"));
    };
  });
  await openMiniApp(page, 301);
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Включить музыку" }).click();
  await expect(page.getByRole("button", { name: "Выключить музыку" })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByRole("button", { name: "Выключить музыку" })).toBeVisible();

  await page.reload();
  await page.waitForTimeout(500);
  await expect(page.getByRole("button", { name: "Включить музыку" })).toBeVisible();
  await page.getByRole("heading", { name: "Рождественский" }).click();
  await expect(page.getByRole("button", { name: "Выключить музыку" })).toBeVisible();
});

test("общая прогулка: двое видят друг друга, чат и уход", async ({ browser }) => {
  test.setTimeout(240_000);
  const enter = async (id: number) => {
    const page = await (await browser.newContext({ baseURL: E2E.baseURL, viewport: { width: 390, height: 664 }, reducedMotion: "reduce" })).newPage();
    await openSeating(page, id, { mode: "3d" });
    await expect(page.locator("[data-phase=ready]")).toBeVisible({ timeout: 40_000 });
    await enterHall(page);
    return page;
  };
  const anna = await enter(301);
  await expect(anna.getByLabel("Людей в зале: 1")).toBeVisible({ timeout: 20_000 });
  const boris = await enter(302);
  await expect(boris.getByLabel("Людей в зале: 2")).toBeVisible({ timeout: 20_000 });
  await expect(anna.getByLabel("Людей в зале: 2")).toBeVisible({ timeout: 20_000 });
  const chat = boris.getByRole("button", { name: "Чат", exact: true });
  await chat.click();
  await boris.getByRole("button", { name: "Сказать: С Рождеством!" }).click();
  await expect(boris.getByRole("log")).toContainText("Вы: С Рождеством!");
  await expect(anna.getByRole("log")).toContainText("С Рождеством!", { timeout: 20_000 });
  // своё сообщение: буквы в поле не двигают человека, Enter отправляет
  await chat.click();
  const field = boris.getByRole("textbox", { name: "Сообщение" });
  expect(await boris.evaluate(() => document.pointerLockElement)).toBeNull(); // мышь свободна
  await field.pressSequentially("Мир вам, wasd ft");
  await field.press("Enter");
  await expect(field).toHaveValue("");
  await expect(boris.getByRole("dialog", { name: "Чат" })).toContainText("Вы: Мир вам, wasd ft");
  await expect(boris.getByRole("button", { name: "Выйти" })).toBeHidden(); // под окном лишних кнопок нет
  await expect(anna.getByRole("log")).toContainText("Мир вам, wasd ft", { timeout: 20_000 });
  await boris.getByRole("button", { name: "Закрыть чат" }).click();
  await expect(boris.getByRole("dialog", { name: "Чат" })).toHaveCount(0);
  // самая длинная кнопка действия не наезжает на сообщения, кто бы ни стоял рядом
  await boris.getByRole("button", { name: "Действия", exact: true }).evaluate((e) => {
    const pad = e.closest(".items-end")!;
    // такая кнопка всегда вместо «Взять» и «Сесть», а у входа теперь стоят стулья
    pad.querySelectorAll<HTMLElement>(":scope > :not(:last-child)").forEach((b) => (b.style.display = "none"));
    const long = document.createElement("button");
    long.id = "long";
    long.className = "fade h-12 px-5 text-[14px] font-medium pl-[46px]";
    long.textContent = "Заплатить 100 баллов";
    pad.prepend(long);
  });
  expect(await crossed(boris)).toEqual([]);
  await boris.evaluate(() => document.getElementById("long")!.remove());
  // обнять можно только с согласия: оба стоят у входа, рядом
  await boris.getByRole("button", { name: "Действия", exact: true }).click();
  await boris.getByRole("dialog", { name: "Действия" }).getByRole("button", { name: "Обнять" }).click();
  const invite = anna.getByRole("alertdialog", { name: "Приглашение обняться" });
  await expect(invite).toBeVisible({ timeout: 20_000 });
  await invite.getByRole("button", { name: "Обнять" }).click();
  await expect(invite).toHaveCount(0);
  await boris.getByRole("button", { name: "Выйти" }).click();
  await expect(anna.getByLabel("Людей в зале: 1")).toBeVisible({ timeout: 20_000 });
  await anna.context().close();
  await boris.context().close();
});

test("общая прогулка: кто в зале, музыка одна на всех, бубенцы командой", async ({ browser, request }) => {
  test.setTimeout(150_000);
  const enter = async (id: number, nick: string) => {
    const page = await (await browser.newContext({ baseURL: E2E.baseURL, viewport: { width: 360, height: 420 }, reducedMotion: "reduce" })).newPage();
    await openSeating(page, id, { mode: "3d" });
    await expect(page.locator("[data-phase=ready]")).toBeVisible({ timeout: 40_000 });
    await enterHall(page, "Парень", nick);
    return page;
  };
  const [anna, boris] = await Promise.all([enter(301, "Снежинка"), enter(302, "Метель")]);
  // список: оба ника, нажать на человека — его карточка
  await anna.getByRole("button", { name: "Людей в зале: 2" }).click({ timeout: 20_000 });
  const list = anna.getByRole("dialog", { name: "Кто в зале" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await expect(list).toContainText("Снежинка · вы");
  await list.getByRole("button", { name: "Метель" }).click();
  await expect(anna.getByRole("dialog", { name: "Игрок" })).toContainText("Место в рейтинге");
  await anna.getByRole("dialog", { name: "Игрок" }).getByRole("button", { name: "Закрыть" }).click();
  await list.getByRole("button", { name: "Закрыть" }).click();
  // организатор видит то же
  await expect.poll(() => sql(`SELECT count(*)::int AS n FROM "Player" WHERE "hallAt" IS NOT NULL`)).toEqual([{ n: 2 }]);
  expect((await request.get("/api/admin/players")).status()).toBe(401);
  // музыка: выключил один — у второго тоже тихо
  const off = (page: Page) => page.getByRole("button", { name: "Выключить музыку" });
  const on = (page: Page) => page.getByRole("button", { name: "Включить музыку" });
  await expect(off(boris)).toBeVisible();
  await off(anna).click();
  await expect(on(boris)).toBeVisible({ timeout: 15_000 });
  await on(boris).click();
  await expect(off(anna)).toBeVisible({ timeout: 15_000 });
  // бубенцы командой: начал один — время пошло у обоих
  await boris.getByRole("button", { name: /^Задания/ }).click();
  await boris.getByRole("button", { name: "Начать командой" }).click();
  for (const page of [anna, boris]) await expect(page.getByRole("timer")).toContainText("Вместе: 0 из 8", { timeout: 15_000 });
  await boris.getByRole("button", { name: "Выйти" }).click();
  await expect.poll(() => sql(`SELECT "nick" FROM "Player" WHERE "hallAt" IS NOT NULL`)).toEqual([{ nick: "Снежинка" }]);
  await anna.context().close();
  await boris.context().close();
});

test("вещи за звёзды: счёт, оплата и что куплено", async ({ request }) => {
  const owned = async () => ((await (await request.get("/api/shop", { headers: tma(301) })).json()) as { owned: number }).owned;
  expect((await request.get("/api/shop")).status()).toBe(401);
  expect((await request.post("/api/shop", { data: { item: "crown" }, headers: tma(301) })).status()).toBe(400);
  expect(await owned()).toBe(0);
  expect(await (await request.post("/api/shop", { data: { item: "ring" }, headers: tma(301) })).json()).toEqual({ link: "https://t.me/$e2e" });
  const paid = { update_id: 2, message: { chat: { id: 301, type: "private" }, from: { id: 301 }, successful_payment: { currency: "XTR", total_amount: 50, invoice_payload: "item:ring", telegram_payment_charge_id: "e2e-ring" } } };
  for (let i = 0; i < 2; i++) expect((await botUpdate(request, paid)).ok()).toBe(true);
  expect(await owned()).toBe(1);
  expect(await sql(`SELECT 1 FROM "Purchase"`)).toHaveLength(1);
  // купленное второй раз не продаётся: вместо счёта сервер напоминает, что вещь уже есть
  expect(await (await request.post("/api/shop", { data: { item: "ring" }, headers: tma(301) })).json()).toEqual({ owned: 1 });
});

test("десятина: счёт в звёздах, запись оплаты и общая сумма для организатора", async ({ request }) => {
  const ask = (stars: unknown, headers: Record<string, string> = tma(301)) => request.post("/api/tithe", { data: { stars }, headers });
  expect((await ask(100, {})).status()).toBe(401);
  for (const bad of [0, -1, 1.5, "100", 10_001]) expect((await ask(bad)).status()).toBe(400);
  expect(await (await ask(100)).json()).toEqual({ link: "https://t.me/$e2e" });

  const paid = { update_id: 1, message: { chat: { id: 301, type: "private" }, from: { id: 301 }, successful_payment: { currency: "XTR", total_amount: 100, invoice_payload: "tithe", telegram_payment_charge_id: "e2e" } } };
  expect((await botUpdate(request, paid, "wrong")).ok()).toBe(false);
  for (let i = 0; i < 2; i++) expect((await botUpdate(request, paid)).ok()).toBe(true);
  expect(await sql(`SELECT "stars" FROM "TithePayment"`)).toEqual([{ stars: 100 }]);

  await adminLogin(request);
  expect((await (await request.get("/api/admin/stats")).json()).tithe).toEqual({ stars: 100, count: 1 });
});

test("организатор гуляет в жёлтом свитере, остальным он не достаётся", async ({ page, browser }) => {
  test.setTimeout(150_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openSeating(page, 301, { mode: "3d", username: "Gold_Tester" });
  await expect(phase(page)).toHaveAttribute("data-phase", "ready", { timeout: 20_000 });
  const own = page.waitForResponse((r) => r.url().includes("/models/person_a.glb") && r.ok());
  await enterHall(page);
  await own;
  // другой человек в прогулке видит жёлтый свитер организатора
  const guest = await browser.newPage();
  await guest.emulateMedia({ reducedMotion: "reduce" });
  const seen = new Promise<string>((resolve) =>
    guest.on("websocket", (ws) => ws.on("framereceived", (f) => {
      const text = String(f.payload);
      if (text.includes('"hi"') || text.includes('"in"') || text.includes('"h"')) resolve(text);
    })),
  );
  await openSeating(guest, 302, { mode: "3d" });
  await expect(phase(guest)).toHaveAttribute("data-phase", "ready", { timeout: 40_000 });
  await enterHall(guest, "Девушка");
  await expect.poll(async () => (await seen).includes('"g"'), { timeout: 20_000 }).toBe(true);
  await guest.close();
  const eyes = page.getByRole("button", { name: "Смотреть своими глазами" });
  await eyes.click();
  await expect(eyes).toHaveAttribute("aria-pressed", "false");
  await page.waitForTimeout(4000);
  await phase(page).locator("canvas").screenshot({ path: "test-results/gold-hero.png" });
});
