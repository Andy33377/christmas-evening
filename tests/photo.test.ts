import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/game/photo/route";
import { atBooth, BOOTH } from "@/lib/game/things";
import { prisma } from "@/lib/db";
import corridor from "@/lib/rooms/corridor.json";
import { free, move, openPart, resetWalk, setDoor } from "@/lib/walk";
import { resetDb } from "./helpers/db";

const user = vi.hoisted(() => ({ id: 0 }));
vi.mock("@/lib/http", async (orig) => ({ ...(await orig<typeof import("@/lib/http")>()), getMiniAppUser: () => (user.id ? { id: user.id, first_name: "Аня" } : null) }));

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(400).fill(7)]);
const post = (body: BodyInit) => POST(new NextRequest("http://x/api/game/photo?chat_id=999", { method: "POST", body, headers: { "Content-Type": "image/jpeg" } }));
const telegram = vi.fn<typeof fetch>();
let next = 5000;

beforeEach(async () => {
  await resetDb();
  vi.stubEnv("TELEGRAM_BOT_TOKEN", "1:test");
  user.id = ++next; // у каждого свой счётчик частоты
  telegram.mockReset().mockImplementation(async () => Response.json({ ok: true }));
  vi.stubGlobal("fetch", telegram);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("снимок с прогулки", () => {
  it("уходит в личный чат тому, кто снимал, а не тому, кого назвал телефон", async () => {
    expect((await post(JPEG)).status).toBe(200);
    const [url, init] = telegram.mock.calls[0];
    expect(String(url)).toMatch(/\/sendPhoto$/);
    const form = init!.body as FormData;
    expect(form.get("chat_id")).toBe(String(user.id));
    expect((form.get("photo") as File).size).toBe(JPEG.length);
  });
  it("без подписи Telegram, не картинка, слишком большая и от закрытого игрока — не отправляется", async () => {
    expect((await post("привет".repeat(50))).status).toBe(400);
    const big = new Uint8Array(3_000_001);
    big.set(JPEG);
    expect((await post(big)).status).toBe(400);
    await prisma.player.create({ data: { telegramId: BigInt(user.id), nick: "Аня", nickKey: "аня", hero: "a", blocked: true } });
    expect((await post(JPEG)).status).toBe(403);
    user.id = 0;
    expect((await post(JPEG)).status).toBe(401);
    expect(telegram).not.toHaveBeenCalled();
  });
  it("человек не запускал бота — отдельный ответ; сбой Telegram — другой; частые снимки останавливаются", async () => {
    telegram.mockResolvedValueOnce(Response.json({ ok: false, error_code: 403, description: "Forbidden: bot was blocked by the user" }));
    expect(await (await post(JPEG)).json()).toEqual({ error: "no_chat" });
    telegram.mockResolvedValueOnce(Response.json({ ok: false, error_code: 400, description: "Bad Request: chat not found" }));
    expect(await (await post(JPEG)).json()).toEqual({ error: "no_chat" });
    telegram.mockRejectedValueOnce(new Error("сеть"));
    expect((await post(JPEG)).status).toBe(502);
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await post(JPEG)).status);
    expect(codes).toEqual([200, 200, 200, 429, 429]);
  });
});

describe("фотозона", () => {
  it("задание засчитывается только рядом с ней и когда она в кадре", () => {
    const near = { x: BOOTH.x + 1.2, z: BOOTH.z };
    expect(atBooth(near, { x: -1, z: 0 })).toBe(true);
    expect(atBooth(near, { x: 1, z: 0 })).toBe(false);
    expect(atBooth({ x: BOOTH.x + 1.2, z: BOOTH.z - 4 }, { x: -1, z: 0 })).toBe(false);
  });
  it("перед ней можно встать, а сквозь ткань не пройти", () => {
    openPart("corridor");
    expect(free({ x: BOOTH.x + 0.9, z: BOOTH.z })).toBe(true);
    expect(free({ x: BOOTH.x, z: BOOTH.z })).toBe(false);
  });
});

describe("туалеты", () => {
  it("можно войти и в комнаты, и в кабинки", () => {
    openPart("corridor");
    for (const id of ["wc_a", "wc_b", "stall_a", "stall_b", "stall_c", "stall_d"]) {
      expect(corridor.doors.some((d) => d.id === id), id).toBe(true);
      setDoor(`corridor.${id}`, true);
    }
    const lobby = { x: -4.7, z: 15.4 };
    for (const way of [
      [[-4.4, 15.67], [-2.6, 15.67], [-2.35, 17], [-2.35, 17.8]],
      [[-4.4, 15.67], [-2.6, 15.67], [-1.4, 16.2], [-1.05, 17], [-1.05, 17.8]],
      [[-5.12, 16], [-5.12, 17.8], [-4.16, 18.3], [-4.16, 19.45]],
      [[-5.12, 16], [-5.12, 17.8], [-5.89, 18.3], [-5.89, 19.45]],
    ]) {
      let at = lobby;
      for (const [x, z] of way) at = move(at, x - at.x, z - at.z);
      const [x, z] = way[way.length - 1];
      expect(Math.hypot(at.x - x, at.z - z), `${x},${z}: ${JSON.stringify(at)}`).toBeLessThan(0.1);
    }
    resetWalk();
  });
});
