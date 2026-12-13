import { describe, expect, it, vi } from "vitest";
import { InitDataError, signInitData, validateInitData } from "@/lib/telegram/init-data";
import { signLoginWidget, validateLoginWidget } from "@/lib/telegram/login-widget";
import { createSessionToken, verifySessionToken } from "@/lib/session";
import { checkChannelMembership } from "@/lib/telegram/membership";

const TOKEN = "123456:TEST-bot-token";
const NOW = 1_766_700_000_000; // мс

function makeInitData(overrides: Record<string, string> = {}, token = TOKEN) {
  const params: Record<string, string> = {
    auth_date: String(Math.floor(NOW / 1000) - 60),
    query_id: "AAE",
    user: JSON.stringify({ id: 777, first_name: "Иван", last_name: "Петров" }),
    ...overrides,
  };
  params.hash = signInitData(params, token);
  return new URLSearchParams(params).toString();
}

describe("Mini App initData", () => {
  it("accepts genuine data", () => {
    expect(validateInitData(makeInitData(), TOKEN, { now: NOW }).id).toBe(777);
  });

  it("rejects forged data (signed with another token)", () => {
    expect(() => validateInitData(makeInitData({}, "999:other"), TOKEN, { now: NOW })).toThrow(InitDataError);
  });

  it("rejects tampered user id", () => {
    const raw = makeInitData().replace("777", "778");
    expect(() => validateInitData(raw, TOKEN, { now: NOW })).toThrow(/bad_hash/);
  });

  it("rejects expired data", () => {
    const raw = makeInitData({ auth_date: String(Math.floor(NOW / 1000) - 2 * 86400) });
    expect(() => validateInitData(raw, TOKEN, { now: NOW })).toThrow(/expired/);
  });

  it("rejects missing data (copied link opened outside Telegram)", () => {
    expect(() => validateInitData("", TOKEN)).toThrow(/missing/);
    expect(() => validateInitData("user=%7B%7D", TOKEN)).toThrow(/missing/);
  });
});

describe("Login Widget", () => {
  const data = () => {
    const d: Record<string, string> = { id: "555", first_name: "Admin", auth_date: String(Math.floor(NOW / 1000)) };
    d.hash = signLoginWidget(d, TOKEN);
    return d;
  };

  it("accepts genuine login", () => {
    expect(validateLoginWidget(data(), TOKEN, { now: NOW })).toBe(555);
  });

  it("rejects tampered id", () => {
    expect(validateLoginWidget({ ...data(), id: "556" }, TOKEN, { now: NOW })).toBeNull();
  });

  it("rejects stale login", () => {
    expect(validateLoginWidget(data(), TOKEN, { now: NOW + 3600_000 })).toBeNull();
  });
});

describe("admin session", () => {
  it("round-trips and expires", () => {
    const t = createSessionToken(555, "secret", NOW);
    expect(verifySessionToken(t, "secret", NOW)).toBe(555);
    expect(verifySessionToken(t, "other", NOW)).toBeNull();
    expect(verifySessionToken(t, "secret", NOW + 13 * 3600_000)).toBeNull();
    expect(verifySessionToken(t.replace(/^./, "x"), "secret", NOW)).toBeNull();
  });
});

describe("channel membership", () => {
  const reply = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;
  const opts = (fetchImpl: typeof fetch) => ({ botToken: TOKEN, channelId: "-100123", fetchImpl });

  it("member and admins pass", async () => {
    for (const status of ["member", "administrator", "creator"]) {
      expect(await checkChannelMembership(1, opts(reply({ ok: true, result: { status } })))).toBe("member");
    }
  });

  it("left / kicked are rejected", async () => {
    expect(await checkChannelMembership(1, opts(reply({ ok: true, result: { status: "left" } })))).toBe("not_member");
    expect(await checkChannelMembership(1, opts(reply({ ok: true, result: { status: "kicked" } })))).toBe("not_member");
  });

  it("network failure is 'unavailable'", async () => {
    const failing = vi.fn(async () => {
      throw new Error("down");
    }) as unknown as typeof fetch;
    expect(await checkChannelMembership(1, opts(failing))).toBe("unavailable");
  });
});
