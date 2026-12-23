import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import { createPace } from "@/components/pace";
import { pack, unpack, type FromRelay, type Pose } from "@/lib/online/protocol";
import { createTicket, displayName } from "@/lib/online/ticket";
import { Track } from "@/lib/online/track";
import { readTicket, startRelay } from "../server/online/relay.mjs";

const SECRET = "s".repeat(40);
const STAND: Pose = { x: 0, z: 0, feet: 0, yaw: 0, sit: 0, low: 0, pray: 0, hold: 0, air: false, seat: -1, out: 0 };

describe("пропуск", () => {
  const ticket = createTicket({ id: 77001122, name: "Анна К.", sees: true }, SECRET);
  it("сервер прогулки понимает пропуск сайта, Telegram ID в нём нет", () => {
    expect(readTicket(ticket, SECRET)).toMatchObject({ name: "Анна К.", sees: true });
    expect(Buffer.from(ticket.split(".")[0], "base64url").toString()).not.toContain("77001122");
  });
  it("чужой ключ, правка и просрочка не проходят", () => {
    const [body, sig] = ticket.split(".");
    const forged = Buffer.from(JSON.stringify({ u: "x", s: true, exp: 9e9 })).toString("base64url");
    for (const bad of [`${forged}.${sig}`, body, "", null, 5, `${body}.zz`]) expect(readTicket(bad as string, SECRET)).toBeNull();
    expect(readTicket(ticket, "d".repeat(40))).toBeNull();
    expect(readTicket(ticket, SECRET, Date.now() + 200_000)).toBeNull();
  });
  it("имя над головой: без невидимых знаков, фамилия одной буквой", () => {
    expect(displayName("Анна", "Кравец")).toBe("Анна К.");
    expect(displayName(" \u202eИван\n", "")).toBe("Иван");
    expect(displayName("я".repeat(99))).toHaveLength(20);
  });
});

describe("движение других людей", () => {
  it("поза переживает передачу", () => {
    const p: Pose = { ...STAND, x: -4.27, z: 6.5, feet: 0.6, yaw: 1.5, sit: 1, pray: 1, seat: 155, out: 0.48 };
    const { at, pose } = unpack(pack(1234.4, p));
    expect(at).toBe(1234);
    expect(pose).toMatchObject({ x: -4.27, z: 6.5, sit: 1, low: 0, pray: 1, air: false, seat: 155, out: 0.48 });
  });
  it("идёт ровно, даже когда сообщения приходят рывками", () => {
    const t = new Track();
    const arrive = [0, 40, 90, 20, 70, 0, 90, 30, 60, 10, 0, 0];
    const inbox = arrive.map((d, i) => ({ sent: i * 100, now: 5000 + i * 100 + d, pose: { ...STAND, x: i * 0.13 } }));
    const xs: number[] = [];
    for (let now = 5000; now < 6100; now += 16) {
      while (inbox.length && inbox[0].now <= now) {
        const m = inbox.shift()!;
        t.push(m.sent, m.pose, m.now);
      }
      xs.push(t.at(now)!.pose.x);
    }
    const steps = xs.slice(20).map((x, i) => x - xs[19 + i]);
    // шаг за кадр 2,08 см; разброс в 2 мм глазу не виден
    for (const s of steps) expect(Math.abs(s / (0.13 * 0.16) - 1)).toBeLessThan(0.1);
  });
  it("после долгой паузы трогается с места, а не ползёт; далёкий скачок — сразу", () => {
    const t = new Track();
    t.push(0, STAND, 1000);
    t.push(5000, { ...STAND, x: 0.1 }, 6000);
    expect(t.at(6000)!.pose.x).toBe(0);
    expect(t.at(6300)!.pose.x).toBe(0.1);
    t.push(5100, { ...STAND, x: 9 }, 6100);
    expect(t.at(6100)!.pose.x).toBe(9);
  });
  it("поворот идёт короткой дугой", () => {
    const t = new Track();
    t.push(0, { ...STAND, yaw: 3.1 }, 0);
    t.push(100, { ...STAND, yaw: -3.1 }, 100);
    expect(Math.abs(t.at(250)!.pose.yaw)).toBeGreaterThan(3.09);
  });
});

describe("подбор чёткости", () => {
  const run = (p: ReturnType<typeof createPace>, ms: (dpr: number) => number, frames = 600) => {
    for (let i = 0; i < frames; i++) if (p.frame(ms(p.dpr)) === "slow") return "slow";
    return p.dpr;
  };
  it("быстрый телефон остаётся чётким, медленный становится плавным", () => {
    expect(run(createPace(2), () => 16.7)).toBe(2);
    expect(run(createPace(2), (d) => 8 * d * d)).toBe(1.5);
  });
  it("снижение не помогло (энергосбережение) — возвращаем чёткость", () => expect(run(createPace(2), () => 33.3)).toBe(2));
  it("безнадёжно медленно — сообщает", () => expect(run(createPace(2), () => 200)).toBe("slow"));
});

describe("сервер прогулки", () => {
  let relay: Awaited<ReturnType<typeof startRelay>>;
  beforeAll(async () => void (relay = await startRelay({ secret: SECRET, port: 0 })));
  afterAll(() => relay.close());

  const join = async (id: number, name = "", sees = false) => {
    const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`);
    const got: FromRelay[] = [];
    let code = 0;
    ws.on("message", (d) => got.push(JSON.parse(d.toString())));
    ws.on("close", (c) => (code = c));
    await new Promise((r) => ws.once("open", r));
    ws.send(JSON.stringify(["t", createTicket({ id, name, sees }, SECRET), "a"]));
    await expect.poll(() => got.some((m) => m.hi)).toBe(true);
    return { ws, got, say: (m: unknown) => ws.send(JSON.stringify(m)), code: () => code };
  };

  it("видят друг друга; имена — только тем, кому можно", async () => {
    const a = await join(1, "Анна К.", true);
    a.say(["s", pack(10, { ...STAND, x: 1.5 })]);
    await new Promise((r) => setTimeout(r, 80));
    const b = await join(2, "Борис", false);
    const [[id, hero, name, state]] = b.got.find((m) => m.hi)!.all!;
    expect([hero, name, state![1]]).toEqual(["a", "", 150]);
    await expect.poll(() => a.got.find((m) => m.in)?.in?.[2]).toBe("Борис");

    a.say(["s", pack(20, { ...STAND, x: 2 })]);
    await expect.poll(() => b.got.flatMap((m) => m.s ?? []).at(-1)).toEqual([id, ...pack(20, { ...STAND, x: 2 })]);
    expect(a.got.flatMap((m) => m.s ?? [])).toHaveLength(0); // себя не слышит

    // чепуха никому не уходит
    for (const bad of [["s", [1, 2]], ["s", [0, 9e9, 0, 0, 0, 0, -1, 0]], ["s", ["1", 0, 0, 0, 0, 0, -1, 0]], ["p", 99], ["h", "z"]]) a.say(bad);
    a.say(["p", 1]);
    await expect.poll(() => b.got.find((m) => m.p)?.p).toEqual([id, 1]);
    expect(b.got.flatMap((m) => m.s ?? [])).toHaveLength(1);
    expect(b.got.some((m) => m.h)).toBe(false);

    a.ws.close();
    await expect.poll(() => b.got.find((m) => m.out)?.out).toBe(id);
    b.ws.close();
  });

  it("второе устройство заменяет первое, без пропуска не пускает", async () => {
    const first = await join(7);
    const second = await join(7);
    await expect.poll(first.code).toBe(4001);
    expect(second.got.find((m) => m.hi)!.all).toEqual([]);
    second.ws.close();

    const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`);
    const closed = new Promise((r) => ws.on("close", r));
    ws.on("open", () => ws.send(JSON.stringify(["t", "нет.такого", "a"])));
    expect(await closed).toBe(4003);
  });

  it("50 человек: каждый получает движение всех остальных", async () => {
    const all = await Promise.all(Array.from({ length: 50 }, (_, i) => join(100 + i)));
    for (let k = 0; k < 10; k++) {
      all.forEach((p) => p.say(["s", pack(k * 100, { ...STAND, x: k / 10 })]));
      await new Promise((r) => setTimeout(r, 100));
    }
    for (const p of all) {
      const rows = p.got.flatMap((m) => m.s ?? []);
      expect(new Set(rows.filter((r) => r[2] === 90).map((r) => r[0])).size).toBe(49);
    }
    all.forEach((p) => p.ws.close());
  }, 20_000);
});
