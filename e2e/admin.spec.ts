import { expect, test, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { E2E } from "./env";
import { adminLogin, botUpdate, openTab, resetDb, sql, tma } from "./helpers";

async function book(page: Page, userId: number, seatId: string, firstName: string, lastName: string) {
  const r = await page.request.post("/api/bookings", { headers: tma(userId), data: { seatId, firstName, lastName } });
  expect(r.ok()).toBe(true);
}

async function login(page: Page, section = "Рассадка") {
  expect(await adminLogin(page.request)).toEqual({ status: "approved" });
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Обзор" })).toBeVisible();
  await openTab(page, section);
}

test.beforeEach(async ({ page }) => {
  await resetDb("OPEN");
  await page.route("https://telegram.org/**", (r) => r.fulfill({ body: "", contentType: "text/javascript" }));
  page.on("dialog", (d) => d.accept());
});

test("вход по QR-коду: подтверждение в боте пускает в админку", async ({ page, request }) => {
  await page.goto("/admin");
  await expect(page.getByText("Вход для администраторов")).toBeVisible();
  await expect(page.getByLabel("QR-код для входа").locator("svg")).toBeVisible();

  const link = await page.getByRole("link", { name: /Telegram/ }).getAttribute("href");
  const nonce = link!.split("login_")[1];
  expect(link).toMatch(/^https:\/\/t\.me\/.+\?start=login_[a-f0-9]{32}$/);

  const from = { id: E2E.adminId };
  expect((await botUpdate(request, { message: { chat: { id: E2E.adminId, type: "private" }, from, text: `/start login_${nonce}` } })).ok()).toBe(true);
  await botUpdate(request, { callback_query: { id: "1", from, data: `login:${nonce}`, message: { chat: { id: E2E.adminId }, message_id: 1 } } });

  await expect(page.getByRole("heading", { name: "Обзор" })).toBeVisible({ timeout: 8000 });
  await expect(page.getByText("Что сделать")).toBeVisible();
});

test("не-администратор не может подтвердить вход, поддельный вебхук отклоняется", async ({ page, request }) => {
  await page.goto("/admin");
  const nonce = (await page.getByRole("link", { name: /Telegram/ }).getAttribute("href"))!.split("login_")[1];

  // поддельный запрос «от Telegram» без секрета
  const forged = await botUpdate(request, { callback_query: { id: "1", from: { id: E2E.adminId }, data: `login:${nonce}` } }, "wrong");
  expect(forged.status()).toBe(403);

  // настоящий вебхук, но человек не админ
  await botUpdate(request, { callback_query: { id: "2", from: { id: 12345 }, data: `login:${nonce}` } });
  const poll = await request.post("/api/admin/login/poll", { data: { nonce } });
  expect(await poll.json()).toEqual({ status: "pending" });
  await expect(page.getByText("Вход для администраторов")).toBeVisible();
});

test("открытие и закрытие рассадки", async ({ page }) => {
  await login(page);
  await page.getByRole("button", { name: "Закрыто", exact: true }).click();
  await expect(page.getByText("Состояние: Закрыто")).toBeVisible();
  expect(await sql(`SELECT state FROM "EventSettings"`)).toEqual([{ state: "CLOSED" }]);
  await page.getByRole("button", { name: "Открыто", exact: true }).click();
  await expect(page.getByText("Состояние: Открыто")).toBeVisible();
});

test("отмена бронирования", async ({ page }) => {
  await book(page, 401, "T02-S04", "Иван", "Петров");
  await login(page);
  await page.getByRole("cell", { name: "Иван Петров" }).click();
  await page.getByRole("button", { name: "Отменить бронь" }).click();
  await expect(page.getByText("Бронь отменена")).toBeVisible();
  await expect(page.getByText("Пока нет бронирований")).toBeVisible();
  expect(await sql(`SELECT action FROM "AuditLog"`)).toEqual([{ action: "cancel_booking" }]);
});

test("место освобождается кнопкой в списке, остальные брони остаются", async ({ page }) => {
  await book(page, 401, "T02-S04", "Иван", "Петров");
  await book(page, 402, "T06-S03", "Анна", "Иванова");
  await login(page);
  const free = page.getByRole("button", { name: "Освободить стол 2, место 4", exact: true });
  await free.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/free-seats.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await free.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/free-seats-phone.png" });
  await free.click();
  await expect(page.getByText("Освобождено: стол 2, место 4")).toBeVisible();
  await expect(page.getByRole("cell", { name: "Иван Петров" })).toHaveCount(0);
  expect(await sql(`SELECT "seatId" FROM "Booking"`)).toEqual([{ seatId: "T06-S03" }]);
});

test("все места освобождаются одной кнопкой, резерв остаётся", async ({ page, request }) => {
  await book(page, 401, "T02-S04", "Иван", "Петров");
  await book(page, 402, "T06-S03", "Анна", "Иванова");
  expect((await request.delete("/api/admin/bookings")).status()).toBe(401);
  await login(page);
  expect((await page.request.post("/api/admin/seats/T05-S12", { data: { note: "Гость" } })).ok()).toBe(true);
  await page.getByRole("button", { name: "Освободить все места" }).click();
  await expect(page.getByText("Освобождено мест: 2")).toBeVisible();
  await expect(page.getByText("Пока нет бронирований")).toBeVisible();
  await expect(page.getByRole("button", { name: "Освободить все места" })).toHaveCount(0);
  expect(await sql(`SELECT count(*)::int AS n FROM "Booking"`)).toEqual([{ n: 0 }]);
  expect(await sql(`SELECT count(*)::int AS n FROM "Seat" WHERE reserved`)).toEqual([{ n: 1 }]);
});

test("перенос участника и запрет переноса на занятое место", async ({ page }) => {
  await book(page, 401, "T06-S02", "Иван", "Петров");
  await book(page, 402, "T06-S03", "Анна", "Иванова");
  await login(page);

  // перенос через API на занятое место — отказ
  const bookingId = (await sql(`SELECT id FROM "Booking" WHERE "seatId"='T06-S02'`))[0].id;
  expect((await page.request.patch(`/api/admin/bookings/${bookingId}`, { data: { seatId: "T06-S03" } })).status()).toBe(409);

  // перенос через интерфейс на свободное место
  await page.getByRole("cell", { name: "Иван Петров" }).click();
  await page.getByRole("button", { name: "Перенести" }).click();
  await expect(page.getByText("Нажмите на свободное место на схеме.")).toBeVisible();
  await page.locator("[data-seat='T06-S04'] rect").last().click();
  await expect(page.getByText("Иван Петров → стол 6, место 4")).toBeVisible();
  expect(await sql(`SELECT "seatId" FROM "Booking" WHERE id=$1`, [bookingId])).toEqual([{ seatId: "T06-S04" }]);
});

test("резервирование и снятие резерва", async ({ page }) => {
  await login(page);
  // через API надёжнее, чем целиться в стул на общей схеме; кнопки проверяем ниже
  expect((await page.request.post("/api/admin/seats/T05-S12", { data: { note: "Семья Петровых" } })).ok()).toBe(true);
  await expect(page.getByText("Резерв", { exact: true }).locator("..").getByText("1")).toBeVisible({ timeout: 8000 });

  const res = await page.request.post("/api/bookings", { headers: tma(403), data: { seatId: "T05-S12", firstName: "А", lastName: "Б" } });
  expect(res.status()).toBe(409);

  await page.locator("[data-table='5']").click();
  await page.waitForTimeout(400);
  await page.locator("[data-seat='T05-S12'] rect").last().click();
  await expect(page.locator("p", { hasText: "Резерв: Семья Петровых" })).toBeVisible();
  await page.getByRole("button", { name: "Снять резерв", exact: true }).click();
  await expect(page.getByText("Резерв снят")).toBeVisible();
  expect(await sql(`SELECT reserved FROM "Seat" WHERE id='T05-S12'`)).toEqual([{ reserved: false }]);
});

test("администратор занимает несколько мест сразу", async ({ page }) => {
  await login(page);
  await page.getByRole("button", { name: "Занять несколько мест" }).click();
  await page.locator("[data-table='1']").click();
  await page.waitForTimeout(400);
  for (const id of ["T01-S01", "T01-S02", "T01-S03"]) await page.locator(`[data-seat='${id}'] rect`).last().click();
  await expect(page.getByText("Выбрано мест: 3")).toBeVisible();
  await page.locator("[data-seat='T01-S03'] rect").last().click();
  await page.getByPlaceholder("Для кого: имя и фамилия").fill("Семья");
  await page.screenshot({ path: "test-results/multi-seats.png" });
  await page.getByRole("button", { name: "Занять места (2)" }).click();
  await expect(page.getByText("Занято мест: 2")).toBeVisible();
  expect(await sql(`SELECT id FROM "Seat" WHERE reserved AND "reserveNote"='Семья' ORDER BY id`)).toEqual([{ id: "T01-S01" }, { id: "T01-S02" }]);
  // в списке видно, для кого; подпись меняется у всех этих мест разом
  await page.getByRole("button", { name: /Семья.*Стол 1: 1, 2/ }).click();
  await page.getByPlaceholder("Для кого: имя и фамилия").fill("Семья Петровых");
  await page.getByRole("button", { name: "Подписать резерв (2)" }).click();
  await expect(page.getByRole("button", { name: /Семья Петровых.*Стол 1: 1, 2/ })).toBeVisible();
  await page.screenshot({ path: "test-results/reserves.png", fullPage: true });
});

test("рассылка всем, кто открывал бота: себе, потом всем, повтор того же текста не уходит", async ({ page }) => {
  await page.request.get("/api/me", { headers: tma(401) }); // открыл приложение
  await botUpdate(page.request, { message: { chat: { id: 402, type: "private" }, from: { id: 402 }, text: "/start" } });
  await botUpdate(page.request, { message: { chat: { id: 403, type: "private" }, from: { id: 403 }, text: "стоп" } });
  await login(page, "Сообщения");
  // первой открыта рассылка про новый квест
  const quest = page.getByAltText("Баннер «Новый квест»");
  await expect.poll(() => quest.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1280);
  const wide = page.viewportSize()!;
  await page.setViewportSize({ width: 360, height: 740 });
  // на телефоне названия рассылок не налезают друг на друга
  expect(await page.getByRole("group", { name: "Какая рассылка" }).getByRole("button").evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth).length)).toBe(0);
  await page.screenshot({ path: "test-results/broadcast-quest.png" });
  await page.setViewportSize(wide);
  // подарки: пар ещё нет, поэтому в бот слать некому
  await page.getByRole("button", { name: "Подпишите подарки" }).click();
  const gifts = page.getByAltText("Баннер «Подпишите подарки»");
  await expect.poll(() => gifts.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1280);
  await expect(page.getByRole("button", { name: "Только в бот (0)" })).toBeDisabled();
  await page.screenshot({ path: "test-results/broadcast-gifts.png", fullPage: true });
  await page.getByRole("button", { name: "Рассадка открыта" }).click();
  const banner = page.getByAltText("Баннер «Рассадка открыта»");
  await expect(banner).toBeVisible();
  await expect.poll(() => banner.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1280);
  await page.screenshot({ path: "test-results/broadcast.png", fullPage: true });
  await page.getByRole("button", { name: "Прислать только мне" }).click();
  await expect(page.getByText("Отправлено вам в личный чат с ботом")).toBeVisible();
  expect(await sql(`SELECT count(*)::int AS n FROM "BroadcastMessage"`)).toEqual([{ n: 0 }]);
  await page.getByRole("button", { name: "Только в бот (2)" }).click();
  await expect(page.getByText("Отправлено: 2, не доставлено: 0.")).toBeVisible();
  expect(await sql(`SELECT "telegramId" FROM "BroadcastMessage" WHERE status='SENT' ORDER BY 1`)).toEqual([{ telegramId: "401" }, { telegramId: "402" }]);
  await page.getByRole("button", { name: "Только в бот (2)" }).click();
  await expect(page.getByText("Отправлять некому: этот текст уже получили все.")).toBeVisible();

  // другая рассылка: одной кнопкой в группу и всем в боте
  await sql(`UPDATE "EventSettings" SET "groupChatId"=-100777, "groupTitle"='Молодёжь', state='WAITING'`);
  await page.reload();
  await openTab(page, "Сообщения");
  await page.getByRole("button", { name: "Рассадка открыта" }).click();
  await expect(page.getByText(/Рассадка сейчас закрыта/)).toBeVisible();
  await page.getByRole("button", { name: "Скоро откроется" }).click();
  await expect(page.getByAltText("Баннер «Скоро откроется»")).toBeVisible();
  await expect(page.getByText(/Рассадка сейчас закрыта/)).toHaveCount(0);
  await page.getByRole("button", { name: "В группу и всем в боте (2)" }).click();
  await expect(page.getByText("Пост в группе. В боте: Отправлено: 2, не доставлено: 0.")).toBeVisible();
  expect(await sql(`SELECT count(*)::int AS n FROM "AuditLog" WHERE action='group_post'`)).toEqual([{ n: 1 }]);
});

test("поиск участников", async ({ page }) => {
  await book(page, 401, "T01-S01", "Иван", "Петров");
  await book(page, 402, "T01-S02", "Анна", "Иванова");
  await login(page);
  await page.getByPlaceholder("Поиск по имени и фамилии").fill("петр");
  await expect(page.getByRole("cell", { name: "Иван Петров" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Анна Иванова" })).toHaveCount(0);
});

test("корректный экспорт Excel и PDF", async ({ page }) => {
  await book(page, 401, "T02-S04", "Александр", "Смирнов");
  await book(page, 402, "T01-S07", "Иван", "Петров");
  await login(page, "Экспорт");

  const [xlsx] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Рассадка списком, Excel" }).click()]);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile((await xlsx.path())!);
  const ws = wb.worksheets[0];
  expect(ws.rowCount).toBe(3);
  expect(ws.getRow(2).getCell(2).value).toBe("Иван Петров"); // сортировка по столу
  expect(ws.getRow(3).getCell(3).value).toBe(2);

  const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Схема зала, PDF" }).click()]);
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
});

test("импорт списка, жеребьёвка, публикация", async ({ page }) => {
  await login(page, "Участники");
  await page.getByRole("button", { name: "Импорт списка" }).click();
  await page.getByLabel("Список участников").fill("Аня Тестова @anya_test\nБоря Тестов @borya_test\nВера Тестова +373 777 00 001\nГоша Тестов @gosha_test ⛔️");
  await page.getByRole("button", { name: "Проверить", exact: true }).click();
  await expect(page.getByText("Новых 4, из них ожидают 1")).toBeVisible();
  expect(await sql(`SELECT count(*)::int AS n FROM "Participant"`)).toEqual([{ n: 0 }]); // проверка ничего не пишет
  await page.getByRole("button", { name: "Импортировать: 4" }).click();
  await expect(page.getByText("Добавлено: 4, подтверждено: 0")).toBeVisible();

  await page.getByLabel("Поиск участников").fill("@gosha");
  await expect(page.getByText("1 из 4")).toBeVisible();

  await openTab(page, "Тайный друг");
  await page.getByRole("button", { name: "Провести жеребьёвку" }).click();
  await expect(page.getByText("Готово, пар: 3")).toBeVisible();
  await expect(page.getByRole("button", { name: "Скачать Excel" })).toHaveCount(0); // файл со всеми парами — только главному
  expect((await page.request.post("/api/admin/friend/export")).status()).toBe(403);
  await page.getByRole("button", { name: "Опубликовать" }).click();
  await expect(page.getByText("Опубликована", { exact: true })).toBeVisible();
  expect(await sql(`SELECT status FROM "SecretFriendRound"`)).toEqual([{ status: "PUBLISHED" }]);
});

test("администратор с полным доступом видит пары, просмотр попадает в журнал", async ({ page }) => {
  await sql(`INSERT INTO "Participant"("fullName","registration","game","updatedAt") VALUES ('Аня','CONFIRMED','PARTICIPATING',now()),('Боря','CONFIRMED','PARTICIPATING',now())`);
  await login(page, "Тайный друг");
  await page.getByRole("button", { name: "Провести жеребьёвку" }).click();
  await page.getByRole("button", { name: "Показать пары" }).click();
  await expect(page.getByText("Аня → Боря")).toBeVisible();
  expect(await sql(`SELECT count(*)::int AS n FROM "AuditLog" WHERE action='friend_reveal'`)).toEqual([{ n: 1 }]);
});

test("парни не дарят парням: отметки ставятся в разделе, без них жеребьёвка не идёт", async ({ page }) => {
  await sql(`UPDATE "EventSettings" SET "noMalePairs"=true`);
  await sql(`INSERT INTO "Participant"("fullName","registration","game","updatedAt") VALUES ('Аня','CONFIRMED','PARTICIPATING',now()),('Боря','CONFIRMED','PARTICIPATING',now()),('Вова','CONFIRMED','PARTICIPATING',now())`);
  await login(page, "Тайный друг");
  await page.getByRole("button", { name: "Провести жеребьёвку" }).click();
  await expect(page.getByText("Не у всех участников отмечено")).toBeVisible();
  await page.getByRole("button", { name: "Аня: девушка" }).click();
  await page.getByRole("button", { name: "Боря: парень" }).click();
  await page.getByRole("button", { name: "Вова: парень" }).click();
  await expect(page.getByText("Парней 2, девушек 1")).toBeVisible();
  await page.getByRole("button", { name: "Провести жеребьёвку" }).click();
  await expect(page.getByText("Парней больше, чем девушек")).toBeVisible();
  await sql(`UPDATE "Participant" SET gender=NULL WHERE "fullName"<>'Боря'`);
  await page.reload();
  await openTab(page, "Тайный друг");
  await page.getByRole("button", { name: "Остальные — девушки" }).click();
  await expect(page.getByText("Парней 1, девушек 2")).toBeVisible();
  await page.getByRole("switch", { name: "Парни не дарят парням" }).click();
  await page.getByRole("button", { name: "Провести жеребьёвку" }).click();
  await expect(page.getByText("Готово, пар: 3")).toBeVisible();
});

test("рассадка: время открытия назначается и отменяется", async ({ page }) => {
  await sql(`UPDATE "EventSettings" SET state='WAITING'`);
  await login(page, "Рассадка");
  await page.getByLabel("Открыть автоматически").fill("2099-12-25T17:00");
  await page.getByRole("button", { name: "Назначить" }).click();
  await expect(page.getByText("Откроется сама")).toBeVisible();
  expect(await sql(`SELECT "opensAt"='2099-12-25 17:00:00+02' AS ok FROM "EventSettings"`)).toEqual([{ ok: true }]);
  await page.getByRole("button", { name: "Отменить", exact: true }).click();
  await expect(page.getByLabel("Открыть автоматически")).toBeVisible();
});

test("пост в группу уходит только по нажатию администратора", async ({ page }) => {
  await login(page, "Объявления");
  await expect(page.getByLabel("Сообщение для группы")).toHaveValue(/Рассадка открыта!/);
  await sql(`UPDATE "EventSettings" SET "groupChatId"=-100777, "groupTitle"='Молодёжь'`);
  await page.reload();
  await openTab(page, "Объявления");
  await expect(page.getByText("Куда: Молодёжь.")).toBeVisible();
  await page.getByRole("button", { name: "Отправить в группу" }).click();
  await expect(page.getByText(/Последний пост:/)).toBeVisible();
  expect(await sql(`SELECT count(*)::int AS n FROM "AuditLog" WHERE action='group_post'`)).toEqual([{ n: 1 }]);
});

test("рассылка: подготовка, подтверждение и очередь, без отправки", async ({ page }) => {
  await sql(`INSERT INTO "Participant"("fullName","username","registration","game","updatedAt") VALUES ('Аня','anya_test','CONFIRMED','PARTICIPATING',now()),('Боря',NULL,'CONFIRMED','PARTICIPATING',now())`);
  await login(page, "Сообщения");
  await expect(page.getByText("Не запущен")).toBeVisible();
  await page.getByRole("button", { name: "Подготовить сообщения" }).click();
  await expect(page.getByText("Подготовлено сообщений: 1")).toBeVisible();
  await expect(page.getByText("нет контакта — 1")).toBeVisible();
  await page.getByRole("button", { name: "Подтвердить и поставить в очередь" }).click();
  await expect(page.getByText("В очереди", { exact: true })).toBeVisible();
  expect(await sql(`SELECT "queuePaused" FROM "EventSettings"`)).toEqual([{ queuePaused: true }]);
  expect(await sql(`SELECT status FROM "OutboxMessage"`)).toEqual([{ status: "QUEUED" }]);
});

test("объявление публикуется и удаляется, имена на местах переключаются", async ({ page }) => {
  await login(page, "Объявления");
  await page.getByLabel("Заголовок").fill("Парковка");
  await page.getByLabel("Текст").fill("Во дворе церкви");
  await page.getByRole("button", { name: "Опубликовать" }).click();
  await expect(page.getByText("Во дворе церкви")).toBeVisible();
  await page.getByRole("button", { name: "Удалить" }).click();
  await expect(page.getByText("Объявлений пока нет")).toBeVisible();

  await openTab(page, "Настройки");
  await page.getByRole("switch", { name: "Имена на местах" }).click();
  await expect(page.getByText("Имена видны участникам")).toBeVisible();
  expect(await sql(`SELECT "showNames" FROM "EventSettings"`)).toEqual([{ showNames: true }]);
});

test("меню: общие показатели, все разделы, закрывается крестиком и Escape", async ({ page }) => {
  await book(page, 401, "T02-S04", "Иван", "Петров");
  await login(page, "Обзор");
  const menu = page.getByRole("dialog", { name: "Меню" });
  await page.getByRole("button", { name: "Меню" }).click();
  await expect(menu.getByText(/1 из \d+ мест занято/)).toBeVisible();
  await expect(menu.getByRole("button", { name: "Выйти" })).toBeVisible();
  await menu.getByRole("button", { name: "Закрыть меню" }).click();
  await expect(menu).toHaveCount(0);
  await page.getByRole("button", { name: "Меню" }).click();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await openTab(page, "Настройки");
  await expect(page.getByRole("heading", { name: "Настройки", level: 1 })).toBeVisible();
});

test("Тайный друг: видно, кто ещё не открыл, и одним нажатием готовится напоминание", async ({ page }) => {
  await sql(`INSERT INTO "Participant"("id","fullName","username","telegramId","link","registration","game","updatedAt") VALUES
    (1,'Андрей Новиков','andrey_n',301,'LINKED','CONFIRMED','PARTICIPATING',now()),
    (2,'Мария Смирнова','maria_s',302,'LINKED','CONFIRMED','PARTICIPATING',now())`);
  await sql(`INSERT INTO "SecretFriendRound"("id","status","publishedAt") VALUES (1,'PUBLISHED',now())`);
  await sql(`INSERT INTO "SecretFriendAssignment"("roundId","giverId","receiverId","viewedAt") VALUES (1,1,2,now()),(1,2,1,NULL)`);
  await login(page, "Тайный друг");
  await expect(page.getByText("Открыли 1 из 2")).toBeVisible();
  await expect(page.getByText("@maria_s")).toBeVisible();
  await page.screenshot({ path: "test-results/friend-not-opened.png", fullPage: true });
  await page.getByRole("button", { name: "Напомнить им" }).click();
  await expect(page.getByRole("combobox").filter({ hasText: "Ещё не открыли Тайного друга (1)" })).toBeVisible();
  await expect(page.getByText(/Ты ещё не посмотрел\(а\), кому готовишь подарок/).first()).toBeVisible();
});

test("весь стол резервируется одним нажатием, занятые места остаются за людьми", async ({ page }) => {
  await book(page, 401, "T01-S04", "Анна", "Иванова");
  await login(page);
  await page.locator("[data-table='1']").click();
  await page.waitForTimeout(400);
  await page.locator("[data-seat='T01-S01'] rect").last().click();
  await expect(page.getByText("Весь стол 1: свободно 11, в резерве 0, занято 1")).toBeVisible();
  await page.getByPlaceholder("Для кого: имя и фамилия").first().fill("Команда");
  await page.getByRole("button", { name: "Зарезервировать весь стол" }).click();
  await expect(page.getByText("Стол 1: в резерве 11, занятые места (1) остались за людьми")).toBeVisible();
  expect(await sql(`SELECT count(*)::int AS n FROM "Seat" WHERE "tableNumber"=1 AND reserved AND "reserveNote"='Команда'`)).toEqual([{ n: 11 }]);
  await page.screenshot({ path: "test-results/table-reserve.png" });
  await page.getByRole("button", { name: "Снять резерв со стола" }).click();
  await expect(page.getByText("Резерв со стола 1 снят")).toBeVisible();
  expect(await sql(`SELECT count(*)::int AS n FROM "Seat" WHERE reserved`)).toEqual([{ n: 0 }]);
});
