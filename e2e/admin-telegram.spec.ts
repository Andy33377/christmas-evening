import { expect, test } from "@playwright/test";
import { E2E } from "./env";
import { openMiniApp, openTab, resetDb, sql, tma } from "./helpers";

test.beforeEach(async ({ page }) => {
  await resetDb("OPEN");
  page.on("dialog", (d) => d.accept());
});

test("администратор открывает админку внутри Telegram без отдельного входа", async ({ page }) => {
  await openMiniApp(page, E2E.adminId, { startParam: "admin" });
  await expect(page).toHaveURL(/\/admin/);
  await expect(page.getByRole("heading", { name: "Обзор" })).toBeVisible();
  await expect(page.getByText("Вход для администраторов")).toHaveCount(0);
  await page.getByRole("button", { name: "Меню" }).click();
  await expect(page.getByRole("dialog", { name: "Меню" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Выйти" })).toHaveCount(0);
});

test("действия админа внутри Telegram работают и пишутся в журнал", async ({ page, request }) => {
  await request.post("/api/bookings", { headers: tma(701), data: { seatId: "T03-S03", firstName: "Иван", lastName: "Петров" } });
  await openMiniApp(page, E2E.adminId, { startParam: "admin" });
  await openTab(page, "Рассадка");
  await page.getByRole("cell", { name: "Иван Петров" }).click();
  await page.getByRole("button", { name: "Отменить бронь" }).click();
  await expect(page.getByText("Бронь отменена")).toBeVisible();
  expect(await sql(`SELECT action, "adminTelegramId" FROM "AuditLog"`)).toEqual([
    { action: "cancel_booking", adminTelegramId: String(E2E.adminId) },
  ]);
});

test("экспорт внутри Telegram отправляется файлом в чат с ботом", async ({ page }) => {
  await openMiniApp(page, E2E.adminId, { startParam: "admin" });
  await openTab(page, "Экспорт");
  await page.getByRole("button", { name: "Список гостей, Excel" }).click();
  await expect(page.getByText("Файл отправлен вам в чат с ботом")).toBeVisible();
});

test("обычный участник по админской ссылке получает отказ", async ({ page, request }) => {
  await openMiniApp(page, 702, { startParam: "admin" });
  await expect(page.getByRole("heading", { name: "Нет прав администратора" })).toBeVisible();
  expect((await request.get("/api/admin/overview", { headers: tma(702) })).status()).toBe(401);
  expect((await request.get("/api/admin/overview", { headers: tma(E2E.adminId) })).status()).toBe(200);
});
