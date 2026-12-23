const port = Number(process.env.E2E_PORT ?? 3100);

/** Окружение E2E. Части набора можно гнать рядом: у каждой свои E2E_PORT, E2E_STUB_PORT и E2E_DATABASE_URL. БД — отдельная тестовая, она очищается перед каждым тестом. */
export const E2E = {
  port,
  baseURL: `http://localhost:${port}`,
  stubPort: Number(process.env.E2E_STUB_PORT ?? 3999),
  relayPort: Number(process.env.E2E_RELAY_PORT ?? 3199),
  onlineSecret: "e2e-online-e2e-online-e2e-online-0123",
  databaseUrl: process.env.E2E_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/christmas_e2e",
  botToken: "123456:E2E-test-token",
  sessionSecret: "e2e-secret-e2e-secret-e2e-secret-0123",
  adminId: 555,
  /** Пользователь, которого заглушка Telegram считает вышедшим из канала. */
  outsiderId: 666,
};
