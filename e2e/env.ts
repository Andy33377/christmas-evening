/** Окружение E2E. БД — отдельная тестовая, она очищается перед каждым тестом. */
export const E2E = {
  port: 3100,
  baseURL: "http://localhost:3100",
  stubPort: 3999,
  databaseUrl: process.env.E2E_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/christmas_e2e",
  botToken: "123456:E2E-test-token",
  sessionSecret: "e2e-secret-e2e-secret-e2e-secret-0123",
  adminId: 555,
  /** Пользователь, которого заглушка Telegram считает вышедшим из канала. */
  outsiderId: 666,
};
