import { expect, test } from "@playwright/test";
import { E2E } from "./env";
import { adminLogin, openMiniApp, openSeating, pickSeat, reserve, resetDb, sql, tma } from "./helpers";

test.beforeEach(() => resetDb("OPEN"));

test("участник закрытого канала входит и видит схему", async ({ page }) => {
  await openSeating(page, 101);
  await expect(page.getByRole("heading", { name: "Рассадка" })).toBeVisible();
  await expect(page.locator("svg[aria-label='Схема зала']")).toBeVisible();
});

test("скопированная ссылка вне Telegram не открывает приложение", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Откройте через Telegram" })).toBeVisible();
  await expect(page.locator("svg[aria-label='Схема зала']")).toHaveCount(0);
});

test("посторонний (не в канале) не получает доступ", async ({ page }) => {
  await openMiniApp(page, E2E.outsiderId);
  await expect(page.getByRole("heading", { name: "Нет доступа" })).toBeVisible();
});

test("поддельные авторизационные данные отклоняются", async ({ page }) => {
  await openMiniApp(page, 101, { token: "999:forged" });
  await expect(page.getByRole("heading", { name: "Откройте через Telegram" })).toBeVisible();
});

test("просроченная авторизация отклоняется", async ({ page }) => {
  await openMiniApp(page, 101, { ageSeconds: 2 * 24 * 3600 });
  await expect(page.getByRole("heading", { name: "Откройте через Telegram" })).toBeVisible();
});

test("имена видны только участникам канала и только с разрешения организатора; посторонние — нет; Telegram ID не утекают", async ({ request }) => {
  await request.post("/api/bookings", {
    headers: tma(201),
    data: { seatId: "T01-S01", firstName: "Мария", lastName: "Смирнова" },
  });
  // по умолчанию имена скрыты
  expect(await (await request.get("/api/seats", { headers: tma(202) })).text()).not.toContain("Смирнова");
  await sql(`UPDATE "EventSettings" SET "showNames"=true`);
  const res = await request.get("/api/seats", { headers: tma(202) });
  expect(res.ok()).toBe(true);
  const body = await res.text();
  expect(JSON.parse(body).seats.find((s: { id: string }) => s.id === "T01-S01")).toEqual({ id: "T01-S01", status: "taken", name: "Мария Смирнова" });
  expect(body).not.toContain("201"); // Telegram ID того, кто сидит

  // посторонний по пересланной ссылке схему с именами не получает
  expect((await request.get("/api/seats", { headers: tma(E2E.outsiderId) })).status()).toBe(403);
});

test("организатор разрешил занимать места всем: гость без канала садится и видит, кто где, только при показе имён", async ({ page, request }) => {
  await request.post("/api/bookings", { headers: tma(201), data: { seatId: "T01-S01", firstName: "Мария", lastName: "Смирнова" } });
  await adminLogin(request);
  expect((await request.patch("/api/admin/state", { data: { openToAll: true } })).ok()).toBe(true);

  await openSeating(page, E2E.outsiderId, { first: "Гость", last: "Новый" });
  await pickSeat(page, "T06-S02");
  await reserve(page, "Гость", "Новый");
  await expect(page.getByText("Ваше место")).toBeVisible();
  const map = async () => (await request.get("/api/seats", { headers: tma(E2E.outsiderId) })).text();
  expect(await map()).not.toContain("Смирнова");
  await sql(`UPDATE "EventSettings" SET "showNames"=true`);
  expect(await map()).toContain("Мария Смирнова");

  // переключатель выключили: новых гостей снова не пускает
  await request.patch("/api/admin/state", { data: { openToAll: false } });
  expect((await request.get("/api/seats", { headers: tma(E2E.outsiderId) })).status()).toBe(403);
});

test("API без авторизации закрыт", async ({ request }) => {
  expect((await request.get("/api/seats")).status()).toBe(401);
  expect((await request.post("/api/bookings", { data: {} })).status()).toBe(401);
  expect((await request.post("/api/bookings", { headers: tma(E2E.outsiderId), data: { seatId: "T01-S01", firstName: "А", lastName: "Б" } })).status()).toBe(403);
});

test("административное API без прав закрыто", async ({ request }) => {
  for (const url of ["/api/admin/overview", "/api/admin/participants", "/api/admin/export?format=xlsx", "/api/admin/guests", "/api/admin/friend", "/api/admin/announcements"]) {
    expect((await request.get(url)).status()).toBe(401);
  }
  expect((await request.post("/api/admin/state", { data: { state: "OPEN" } })).status()).toBe(401);
  expect((await request.post("/api/admin/friend/pairs", { headers: tma(101) })).status()).toBe(401);
  expect((await request.post("/api/admin/friend/export", { headers: tma(101) })).status()).toBe(401);
  // администратор с полным доступом пары видит, но файлом их выгружает только главный
  expect((await request.post("/api/admin/friend/pairs", { headers: tma(E2E.adminId) })).status()).toBe(200);
  expect((await request.post("/api/admin/friend/export", { headers: tma(E2E.adminId) })).status()).toBe(403);
  // участник Mini App с валидной initData, но не из списка админов
  expect((await request.get("/api/admin/overview", { headers: tma(101) })).status()).toBe(401);
});
