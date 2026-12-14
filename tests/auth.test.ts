import { beforeEach, describe, expect, it, vi } from "vitest";
import { InitDataError, signInitData, validateInitData } from "@/lib/telegram/init-data";
import { isValidWebhookSecret, webhookSecret } from "@/lib/telegram/bot-api";
import { createSessionToken, verifySessionToken } from "@/lib/session";
import { checkChannelMembership, clearMembershipCache, MEMBER_CACHE_MS } from "@/lib/telegram/membership";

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

describe("bot webhook secret", () => {
  it("accepts only the derived secret", () => {
    expect(isValidWebhookSecret(webhookSecret("s3cret"), "s3cret")).toBe(true);
    expect(isValidWebhookSecret(webhookSecret("other"), "s3cret")).toBe(false);
    expect(isValidWebhookSecret(null, "s3cret")).toBe(false);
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
  const noSleep = vi.fn(async () => {});
  const opts = (fetchImpl: typeof fetch, extra = {}) => ({ botToken: TOKEN, channelId: "-100123", fetchImpl, sleep: noSleep, ...extra });

  beforeEach(() => {
    clearMembershipCache();
    noSleep.mockClear();
  });

  it("member and admins pass", async () => {
    for (const [id, status] of [[1, "member"], [2, "administrator"], [3, "creator"]] as const) {
      expect(await checkChannelMembership(id, opts(reply({ ok: true, result: { status } })))).toBe("member");
    }
  });

  it("left / kicked are rejected", async () => {
    expect(await checkChannelMembership(4, opts(reply({ ok: true, result: { status: "left" } })))).toBe("not_member");
    expect(await checkChannelMembership(5, opts(reply({ ok: true, result: { status: "kicked" } })))).toBe("not_member");
  });

  it("network failure is 'unavailable' after retries", async () => {
    const failing = vi.fn(async () => {
      throw new Error("down");
    }) as unknown as typeof fetch;
    expect(await checkChannelMembership(6, opts(failing))).toBe("unavailable");
    expect(failing).toHaveBeenCalledTimes(3);
  });

  it("при «слишком много запросов» ждёт и повторяет — человек этого не замечает", async () => {
    const replies = [
      { ok: false, error_code: 429, description: "Too Many Requests: retry after 2", parameters: { retry_after: 2 } },
      { ok: true, result: { status: "member" } },
    ];
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(replies.shift()))) as unknown as typeof fetch;
    expect(await checkChannelMembership(7, opts(fetchImpl))).toBe("member");
    expect(noSleep).toHaveBeenCalledWith(2000);
  });

  it("помнит подтверждённого участника несколько минут и не спрашивает Telegram повторно", async () => {
    let t = 1_000_000;
    const fetchImpl = reply({ ok: true, result: { status: "member" } });
    const o = opts(fetchImpl, { now: () => t });
    await checkChannelMembership(8, o);
    await checkChannelMembership(8, o);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    t += MEMBER_CACHE_MS + 1;
    await checkChannelMembership(8, o);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("не запоминает тех, кого нет в канале", async () => {
    const fetchImpl = reply({ ok: true, result: { status: "left" } });
    await checkChannelMembership(9, opts(fetchImpl));
    await checkChannelMembership(9, opts(fetchImpl));
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
