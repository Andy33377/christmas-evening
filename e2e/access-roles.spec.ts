import { expect, test } from "@playwright/test";
import { E2E } from "./env";
import { initData, openMiniApp, openTab, resetDb, sql, tma } from "./helpers";

const as = (id: number, username: string) => ({ Authorization: `tma ${initData(id, { username })}` });

test.beforeEach(async ({ page }) => {
  await resetDb("OPEN");
  await sql(`UPDATE "Admin" SET role='SUPERADMIN'`);
  page.on("dialog", (d) => d.accept());
});

test("главный выдаёт доступ по username и убирает его", async ({ page, request }) => {
  await openMiniApp(page, E2E.adminId, { startParam: "admin" });
  await openTab(page, "Настройки");
  await page.getByRole("button", { name: "Добавить людей" }).click();
  await page.getByLabel("Username в Telegram").fill("@Test_One, test_two");
  await page.getByRole("button", { name: "Полный доступ" }).click();
  await page.getByRole("button", { name: "Выдать доступ" }).click();
  await expect(page.getByText("@test_one")).toBeVisible();
  await expect(page.getByText("@test_two")).toBeVisible();
  expect((await request.get("/api/admin/guests", { headers: as(811, "Test_One") })).status()).toBe(200);
  await page.getByRole("button", { name: "Убрать доступ: @test_two" }).click();
  await expect(page.getByText("@test_two")).toHaveCount(0);
  expect((await request.get("/api/admin/guests", { headers: as(812, "test_two") })).status()).toBe(401);
});

test("полный доступ: всё, кроме пар Тайного друга и списка доступа", async ({ request }) => {
  await sql(`INSERT INTO "AdminInvite"("username","role") VALUES ('test_full','ADMIN')`);
  const headers = as(820, "test_full");
  for (const path of ["overview", "stats", "guests", "friend", "comms", "announcements"]) expect((await request.get(`/api/admin/${path}`, { headers })).status(), path).toBe(200);
  expect((await request.get("/api/admin/access", { headers })).status()).toBe(403);
  expect((await request.post("/api/admin/access", { headers, data: { usernames: ["test_more"], role: "ADMIN" } })).status()).toBe(403);
  expect((await request.post("/api/admin/friend/pairs", { headers })).status()).toBe(403);
  expect((await request.post("/api/admin/friend/export", { headers })).status()).toBe(403);
});

test("только аналитика: видны цифры, разделы и личные данные закрыты", async ({ page, request }) => {
  await request.post("/api/bookings", { headers: tma(701), data: { seatId: "T03-S03", firstName: "Иван", lastName: "Петров" } });
  await sql(`INSERT INTO "AdminInvite"("username","role") VALUES ('test_viewer','VIEWER')`);
  const headers = as(830, "test_viewer");
  const overview = await request.get("/api/admin/overview", { headers });
  expect(overview.status()).toBe(200);
  expect(await overview.text()).not.toContain("Петров");
  expect((await overview.json()).counts.taken).toBe(1);
  for (const path of ["guests", "friend", "comms", "announcements", "participants", "access", "export?kind=guests_xlsx"]) expect((await request.get(`/api/admin/${path}`, { headers })).status(), path).toBe(403);
  for (const path of ["state", "guests", "friend", "comms", "announcements", "friend/pairs", "friend/export", "export/send", "guests/import", "guests/confirm-links", "seats/T01-S01"])
    expect((await request.post(`/api/admin/${path}`, { headers, data: {} })).status(), path).toBe(403);

  await openMiniApp(page, 830, { startParam: "admin" });
  await expect(page.getByRole("heading", { name: "Обзор" })).toBeVisible();
  await expect(page.getByText("Места заняты")).toBeVisible();
  await expect(page.getByText("Что сделать")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Разделы" })).toHaveCount(0);
  await page.getByRole("button", { name: "Меню" }).click();
  await expect(page.getByRole("navigation", { name: "Все разделы" }).getByRole("button")).toHaveCount(1);
});
