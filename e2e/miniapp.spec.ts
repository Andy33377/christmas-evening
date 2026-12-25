import { expect, test } from "@playwright/test";
import { openMiniApp, openSeating, openTab, pickSeat, reserve, resetDb, sql, tma, viewBoxWidth } from "./helpers";

const ME = 301;

test.beforeEach(() => resetDb("OPEN"));

test("бронирование места и сохранение после перезагрузки", async ({ page }) => {
  await openSeating(page, ME, { first: "Андрей", last: "Новиков" });
  await pickSeat(page, "T06-S02");
  await expect(page.getByText("Стол 6 · Место 2")).toBeVisible();
  // сначала «Зарезервировать», потом анкета; пустую отправить нельзя
  await expect(page.getByLabel("Имя")).toHaveCount(0);
  await page.getByRole("button", { name: "Зарезервировать" }).click();
  await expect(page.getByRole("button", { name: "Подтвердить" })).toBeDisabled();
  await page.getByLabel("Имя").fill("Андрей");
  await page.getByLabel("Фамилия").fill("Новиков");
  await page.getByRole("button", { name: "Подтвердить" }).click();
  await expect(page.getByText("Ваше место")).toBeVisible();
  await expect(page.getByText("Стол 6 · Место 2")).toBeVisible();

  const rows = await sql(`SELECT u."telegramId", u."firstName", s."tableNumber", s."seatNumber" FROM "Booking" b JOIN "User" u ON u.id=b."userId" JOIN "Seat" s ON s.id=b."seatId"`);
  expect(rows).toEqual([{ telegramId: String(ME), firstName: "Андрей", tableNumber: 6, seatNumber: 2 }]);

  await page.reload();
  await openTab(page, "Рассадка");
  await expect(page.getByText("Ваше место")).toBeVisible();
  await expect(page.getByText("Стол 6 · Место 2")).toBeVisible();
});

test("пока человек вводил имя, место заняли — понятное сообщение", async ({ page, request }) => {
  await openSeating(page, ME);
  await pickSeat(page, "T03-S05");
  await page.getByRole("button", { name: "Зарезервировать" }).click();
  await page.getByLabel("Имя").fill("Андрей");
  await page.getByLabel("Фамилия").fill("Новиков");

  const other = await request.post("/api/bookings", { headers: tma(302), data: { seatId: "T03-S05", firstName: "Другой", lastName: "Человек" } });
  expect(other.ok()).toBe(true);

  await page.getByRole("button", { name: "Подтвердить" }).click();
  await expect(page.getByText("Это место уже занято. Пожалуйста, выберите другое.")).toBeVisible();
  await expect(page.getByText("Ваше место")).toHaveCount(0);
});

test("кнопка из рассылки открывает сразу рассадку; второе место на то же имя занять нельзя", async ({ page, request }) => {
  await request.post("/api/bookings", { headers: tma(302), data: { seatId: "T03-S05", firstName: "Андрей", lastName: "Новиков" } });
  await page.addInitScript(() => localStorage.setItem("hallMode", "2d"));
  await openMiniApp(page, ME, { startParam: "seats" });
  await expect(page.getByRole("heading", { name: /Рассадка/ })).toBeVisible();
  await pickSeat(page, "T04-S04");
  await reserve(page, "андрей", "Новиков");
  await expect(page.getByText("На это имя и фамилию место уже занято")).toBeVisible();
});

test("двойное нажатие «Подтвердить» создаёт одну бронь", async ({ page }) => {
  await openSeating(page, ME);
  await pickSeat(page, "T04-S04");
  await page.getByRole("button", { name: "Зарезервировать" }).dblclick();
  await page.getByLabel("Имя").fill("Андрей");
  await page.getByLabel("Фамилия").fill("Новиков");
  await page.getByRole("button", { name: "Подтвердить" }).dblclick();
  await expect(page.getByText("Ваше место")).toBeVisible();
  expect(await sql(`SELECT count(*)::int AS n FROM "Booking"`)).toEqual([{ n: 1 }]);
});

test("одно место на человека: отменил бронь — выбрал другое", async ({ page }) => {
  page.on("dialog", (d) => d.accept());
  await openSeating(page, ME);
  await pickSeat(page, "T04-S04");
  await reserve(page);
  await expect(page.getByText("Ваше место")).toBeVisible();
  await page.getByRole("button", { name: "Отказаться и выбрать другое место" }).click();
  await expect(page.getByText("Вы отказались от места. Выберите другое.")).toBeVisible();
  await expect(page.getByText("Ваше место")).toHaveCount(0);
  await pickSeat(page, "T05-S02");
  await page.getByRole("button", { name: "Зарезервировать" }).click();
  await expect(page.getByLabel("Фамилия")).toHaveValue("Новиков"); // второй раз писать не нужно
  await page.getByRole("button", { name: "Подтвердить" }).click();
  await expect(page.getByText("Ваше место")).toBeVisible();
  await expect(page.getByText("Стол 5 · Место 2")).toBeVisible();
  expect(await sql(`SELECT "seatId" FROM "Booking"`)).toEqual([{ seatId: "T05-S02" }]);
});

test("рассадка открывается сама в назначенное время, приложение перезагружать не нужно", async ({ page }) => {
  await resetDb("WAITING");
  await sql(`UPDATE "EventSettings" SET "opensAt"='2099-12-25 17:00:00+02'`);
  await openSeating(page, ME);
  await expect(page.getByText(/Бронирование откроется: .*25 декабря, 17:00/)).toBeVisible();
  await pickSeat(page, "T01-S01");
  await expect(page.getByRole("button", { name: "Зарезервировать" })).toHaveCount(0);
  await sql(`UPDATE "EventSettings" SET "opensAt"=now()`);
  await expect(page.getByRole("button", { name: "Зарезервировать" })).toBeVisible({ timeout: 10_000 });
});

test("кнопка под постом в группе открывает сразу «Тайного друга»", async ({ page }) => {
  await openMiniApp(page, ME, { startParam: "friend" });
  const dock = page.getByRole("navigation", { name: "Разделы" });
  await expect(dock.getByRole("button", { name: "Тайный друг" })).toHaveAttribute("aria-current", "page");
  await openTab(page, "Рассадка");
  await expect(page.getByRole("heading", { name: "Рассадка" })).toBeVisible();
});

test("до открытия рассадки выбрать место нельзя", async ({ page }) => {
  await resetDb("WAITING");
  await openSeating(page, ME);
  await expect(page.getByText("Бронирование ещё не открыто")).toBeVisible();
  await pickSeat(page, "T01-S01");
  await expect(page.getByText("Занять место можно будет, когда организатор откроет рассадку.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Зарезервировать" })).toHaveCount(0);
});

test("после закрытия видна схема и своё место, новых броней нет", async ({ page, request }) => {
  await request.post("/api/bookings", { headers: tma(ME), data: { seatId: "T09-S09", firstName: "Андрей", lastName: "Новиков" } });
  await sql(`UPDATE "EventSettings" SET state='CLOSED'`);
  await openSeating(page, ME);
  await expect(page.getByText("Ваше место")).toBeVisible();
  await expect(page.getByText("Стол 9 · Место 9")).toBeVisible();
  const late = await request.post("/api/bookings", { headers: tma(303), data: { seatId: "T09-S08", firstName: "А", lastName: "Б" } });
  expect(late.status()).toBe(409);
});

test("статусы мест обновляются сами", async ({ page, request }) => {
  await openSeating(page, ME);
  await expect(page.getByText(/Свободно 156/)).toBeVisible();
  await request.post("/api/bookings", { headers: tma(304), data: { seatId: "T12-S01", firstName: "А", lastName: "Б" } });
  await expect(page.getByText(/Свободно 155/)).toBeVisible({ timeout: 8000 });
});

test("масштабирование схемы", async ({ page }) => {
  await openSeating(page, ME);
  const full = await viewBoxWidth(page);
  await page.getByRole("button", { name: "Приблизить" }).click();
  await expect.poll(() => viewBoxWidth(page)).toBeLessThan(full);
  await page.getByRole("button", { name: "Весь зал" }).click();
  await expect.poll(() => viewBoxWidth(page)).toBeCloseTo(full, 0);
});

test("восстановление после временной потери соединения", async ({ page, context, request }) => {
  await openSeating(page, ME);
  await expect(page.getByText(/Свободно 156/)).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText("Нет соединения — статусы мест могут быть неактуальны")).toBeVisible({ timeout: 10000 });
  await request.post("/api/bookings", { headers: tma(305), data: { seatId: "T02-S02", firstName: "А", lastName: "Б" } });
  await context.setOffline(false);
  await expect(page.getByText(/Свободно 155/)).toBeVisible({ timeout: 10000 });
  await expect(page.getByText("Нет соединения — статусы мест могут быть неактуальны")).toHaveCount(0);
});

test("нажатие на занятый стул показывает, кто его зарезервировал, и открывает переписку", async ({ page, request }) => {
  await request.post("/api/bookings", { headers: tma(306, "Anna_Test"), data: { seatId: "T05-S04", firstName: "Анна", lastName: "Иванова" } });
  await sql(`UPDATE "Seat" SET reserved=true, "reserveNote"='Семья Петровых' WHERE id='T05-S05'`);
  await openSeating(page, ME);
  await pickSeat(page, "T05-S05");
  const reserve = page.getByRole("region", { name: "Кто занял место" });
  await expect(reserve).toContainText("Стол 5 · Место 5 · зарезервировано");
  await expect(reserve).toContainText("Семья Петровых");
  await page.screenshot({ path: "test-results/guest-reserve.png" });
  await pickSeat(page, "T05-S04");
  await expect(page.getByText("Стол 5 · Место 4 — уже зарезервировано")).toBeVisible();

  // организатор разрешил показывать имена
  await sql(`UPDATE "EventSettings" SET "showNames"=true`);
  await page.reload();
  await openTab(page, "Рассадка");
  await pickSeat(page, "T05-S04");
  const card = page.getByRole("region", { name: "Кто занял место" });
  await expect(card).toContainText("Стол 5 · Место 4 · зарезервировано");
  await expect(card).toContainText("Анна Иванова");
  await page.evaluate(() => (window.open = (url) => (((window as unknown as { __url: string }).__url = String(url)), null)));
  await card.getByRole("button", { name: "Написать в Telegram" }).click();
  const url = new URL(await page.evaluate(() => (window as unknown as { __url: string }).__url));
  expect(url.origin + url.pathname).toBe("https://t.me/Anna_Test");
  expect(url.searchParams.get("text")).toContain("стол 5, место 4");
  await expect(page.getByRole("button", { name: "Зарезервировать" })).toHaveCount(0);
});

test("своё место уже есть: видно соседа, карточку можно закрыть; без ника написать нельзя", async ({ page, request }) => {
  await sql(`UPDATE "EventSettings" SET "showNames"=true`);
  await request.post("/api/bookings", { headers: tma(306), data: { seatId: "T05-S04", firstName: "Анна", lastName: "Иванова" } });
  await request.post("/api/bookings", { headers: tma(ME), data: { seatId: "T05-S02", firstName: "Андрей", lastName: "Новиков" } });
  await openSeating(page, ME);
  await expect(page.getByText("У вас нет ника в Telegram")).toBeVisible();
  await pickSeat(page, "T05-S04");
  const card = page.getByRole("region", { name: "Кто занял место" });
  await expect(card).toContainText("Анна Иванова");
  await expect(card).toContainText("написать отсюда нельзя");
  await expect(card.getByRole("button", { name: "Написать в Telegram" })).toHaveCount(0);
  await card.getByRole("button", { name: "Закрыть" }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByText("Ваше место")).toBeVisible();
});

test("на главной есть ссылка на карту", async ({ page }) => {
  await openMiniApp(page, 101);
  await expect(page.getByRole("link", { name: /Как добраться/ })).toHaveAttribute("href", /^https:\/\/maps\.app\.goo\.gl\//);
});

test("на телефоне приложение просит полный экран, на компьютере и в старом Telegram — нет", async ({ page }) => {
  const asked = async (platform: string, version: number) => {
    await page.unrouteAll();
    await openMiniApp(page, 901);
    await page.unrouteAll();
    // подставной SDK: запоминаем вызов
    await page.route("https://telegram.org/**", (r) =>
      r.fulfill({
        contentType: "text/javascript",
        body: `window.Telegram={WebApp:{platform:${JSON.stringify(platform)},initData:"",initDataUnsafe:{},ready(){},expand(){},isVersionAtLeast:(v)=>${version}>=Number(v),requestFullscreen(){window.__full=true}}}`,
      }),
    );
    await page.reload();
    await expect(page.getByRole("navigation", { name: "Разделы" })).toBeVisible();
    return page.evaluate(() => !!(window as unknown as { __full?: boolean }).__full);
  };
  expect(await asked("ios", 8)).toBe(true);
  expect(await asked("tdesktop", 8)).toBe(false);
  expect(await asked("android", 7.1)).toBe(false);
});
