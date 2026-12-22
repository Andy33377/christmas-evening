import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { approveLoginRequest, createLoginRequest, handleBotUpdate, LOGIN_TTL_MS, pollLoginRequest } from "@/lib/admin-login";
import { ADMIN_ID, resetDb } from "./helpers/db";

beforeEach(async () => {
  await resetDb();
  await prisma.loginRequest.deleteMany();
  await prisma.admin.create({ data: { telegramId: BigInt(ADMIN_ID) } });
});
afterAll(() => prisma.$disconnect());

const start = (from: number, nonce: string) => ({
  message: { chat: { id: from, type: "private" }, from: { id: from }, text: `/start login_${nonce}` },
});
const press = (from: number, nonce: string) => ({
  callback_query: { id: "cb1", from: { id: from }, data: `login:${nonce}`, message: { chat: { id: from }, message_id: 5 } },
});

describe("вход на сайт через бота", () => {
  it("полный путь: QR → бот → подтверждение → сессия", async () => {
    const nonce = await createLoginRequest();
    const call = vi.fn(async () => ({ ok: true }));

    await handleBotUpdate(start(ADMIN_ID, nonce), call, "Bot");
    expect(call).toHaveBeenCalledWith("sendMessage", expect.objectContaining({
      reply_markup: { inline_keyboard: [[{ text: "Подтвердить вход", callback_data: `login:${nonce}` }]] },
    }));
    expect(await pollLoginRequest(nonce)).toEqual({ status: "pending" });

    await handleBotUpdate(press(ADMIN_ID, nonce), call, "Bot");
    expect(await pollLoginRequest(nonce)).toEqual({ status: "approved", telegramId: ADMIN_ID });
    // одноразово
    expect(await pollLoginRequest(nonce)).toEqual({ status: "expired" });
  });

  it("не-администратор не может подтвердить вход", async () => {
    const nonce = await createLoginRequest();
    const call = vi.fn(async () => ({ ok: true }));
    await handleBotUpdate(start(12345, nonce), call, "Bot");
    expect(call).toHaveBeenCalledWith("sendMessage", expect.objectContaining({ text: "Этот аккаунт не входит в список администраторов." }));
    expect(await approveLoginRequest(nonce, { id: 12345 })).toBe("not_admin");
    expect(await pollLoginRequest(nonce)).toEqual({ status: "pending" });
  });

  it("устаревший и выдуманный запрос не работают", async () => {
    const nonce = await createLoginRequest();
    await prisma.loginRequest.update({ where: { id: nonce }, data: { createdAt: new Date(Date.now() - LOGIN_TTL_MS - 1000) } });
    expect(await approveLoginRequest(nonce, { id: ADMIN_ID })).toBe("expired");
    expect(await pollLoginRequest("0".repeat(32))).toEqual({ status: "expired" });
    expect(await pollLoginRequest("../etc")).toEqual({ status: "expired" });
  });

  it("обычный /start присылает кнопку приложения", async () => {
    const call = vi.fn(async () => ({ ok: true }));
    await handleBotUpdate({ message: { chat: { id: 1, type: "private" }, from: { id: 1 }, text: "/start" } }, call, "ChristmasEveningSeatsBot");
    expect(call).toHaveBeenCalledWith("sendMessage", expect.objectContaining({
      reply_markup: { inline_keyboard: [[{ text: "Открыть приложение", url: "https://t.me/ChristmasEveningSeatsBot/seats" }]] },
    }));
  });
});
