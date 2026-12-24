import { defineConfig, devices } from "@playwright/test";
import { E2E } from "./e2e/env";

/**
 * E2E: собранное приложение (npm run build) + заглушка Telegram Bot API + отдельная тестовая БД.
 * Запуск: npm run build && npm run test:e2e
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1, // тесты делят одну БД
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: E2E.baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "iphone", use: { ...devices["iPhone 13"], browserName: "chromium" }, testMatch: /miniapp|access|admin-telegram|friend|game/ },
    { name: "android", use: { ...devices["Pixel 7"] }, testMatch: /miniapp/ },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1400, height: 900 } }, testMatch: /admin\.spec/ },
  ],
  webServer: [
    { command: "npx tsx e2e/telegram-stub.ts", port: E2E.stubPort, reuseExistingServer: !process.env.CI },
    { command: "node server/online/relay.mjs", port: E2E.relayPort, reuseExistingServer: false, env: { PORT: String(E2E.relayPort), ONLINE_SECRET: E2E.onlineSecret } },
    {
      command: `npx next start -p ${E2E.port}`,
      port: E2E.port,
      reuseExistingServer: false,
      env: {
        NODE_ENV: "production",
        DATABASE_URL: E2E.databaseUrl,
        TELEGRAM_BOT_TOKEN: E2E.botToken,
        TELEGRAM_CHANNEL_ID: "-100123",
        TELEGRAM_API_BASE: `http://127.0.0.1:${E2E.stubPort}`,
        SESSION_SECRET: E2E.sessionSecret,
        ONLINE_URL: `ws://localhost:${E2E.relayPort}`,
        ONLINE_SECRET: E2E.onlineSecret,
        GOLD_HERO_USERNAMES: "gold_tester",
      },
    },
  ],
});
