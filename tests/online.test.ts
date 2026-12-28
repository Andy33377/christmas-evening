import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import { wrap } from "@/components/others";
import { createPace, keepDpr, startDpr } from "@/components/pace";
import { CHAT, pack, PASSENGER, unpack, type FromRelay, type Pose } from "@/lib/online/protocol";
import { createTicket, readGift } from "@/lib/online/ticket";
import { Track } from "@/lib/online/track";
import { cleanText, readTicket, startRelay } from "../server/online/relay.mjs";

const SECRET = "s".repeat(40);
const STAND: Pose = { x: 0, z: 0, feet: 0, yaw: 0, sit: 0, low: 0, pray: 0, hold: 0, kneel: 0, air: false, seat: -1, out: 0 };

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
});

describe("движение других людей", () => {
  it("поза переживает передачу", () => {
    const p: Pose = { ...STAND, x: -4.27, z: 6.5, feet: 0.6, yaw: 1.5, sit: 1, pray: 1, seat: 155, out: 0.48 };
    const { at, pose } = unpack(pack(1234.4, p));
    expect(at).toBe(1234);
    expect(pose).toMatchObject({ x: -4.27, z: 6.5, sit: 1, low: 0, pray: 1, kneel: 0, air: false, seat: 155, out: 0.48 });
    // нижний этаж: сервер не принимает высоту ниже −1 м, поэтому она едет сдвинутой
    for (const feet of [-3.15, -2.7, -0.3, 0, 0.8, 1.2]) {
      const row = pack(0, { ...STAND, feet });
      expect(row[3]).toBeGreaterThanOrEqual(-100);
      expect(row[3]).toBeLessThanOrEqual(600);
      expect(unpack(row).pose.feet).toBeCloseTo(feet, 2);
    }
    // чердак выше двух метров — не нижний этаж, а сад за церковью дальше границы сервера
    for (const [z, feet] of [[12, 3.6], [36.5, -0.3], [21, 2.4], [4, 3.72], [16.9, 3.72], [4, 4.3], [20, 2.1], [23, 0.4], [20, 3.9], [31.4, -0.3], [10, -2.7]]) {
      const row = pack(0, { ...STAND, z, feet });
      expect(Math.abs(row[2])).toBeLessThanOrEqual(3000);
      expect(row[7]).toBeLessThanOrEqual(60);
      const { pose } = unpack(row);
      expect(pose.z).toBeCloseTo(z, 2);
      expect(pose.feet).toBeCloseTo(feet, 2);
      expect(pose.out).toBe(0);
    }
    for (const [kneel, air] of [[1, false], [0.5, true], [0, true]] as const) expect(unpack(pack(0, { ...STAND, pray: 1, kneel, air })).pose).toMatchObject({ pray: 1, kneel, air });
    // сервер (и старый тоже) принимает позу не длиннее пяти цифр
    expect(pack(0, { ...STAND, sit: 1, low: 1, pray: 1, hold: 1, kneel: 1, air: true })[5]).toBeLessThanOrEqual(99999);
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
  it("мобильная сеть с задержками до 0,3 с: человек не замирает и не прыгает", () => {
    const t = new Track();
    const late = [0, 250, 40, 300, 10, 220, 0, 280, 30, 90];
    let last = 0;
    // по одному соединению сообщения приходят по порядку
    const inbox = Array.from({ length: 90 }, (_, i) => ({ sent: i * 100, now: (last = Math.max(last, 5000 + i * 100 + late[i % late.length])), pose: { ...STAND, x: i * 0.13 } }));
    const xs: number[] = [];
    for (let now = 5000; now < 13_500; now += 16) {
      while (inbox.length && inbox[0].now <= now) {
        const m = inbox.shift()!;
        t.push(m.sent, m.pose, m.now);
      }
      xs.push(t.at(now)!.pose.x);
    }
    // после четырёх секунд запас подобран
    for (let i = 250; i < xs.length; i++) expect(Math.abs((xs[i] - xs[i - 1]) / (0.13 * 0.16) - 1)).toBeLessThan(0.15);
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

describe("текст сообщения", () => {
  it("лишнее обрезается, составные эмодзи целы", () => {
    expect(cleanText("я".repeat(300))).toHaveLength(CHAT.max);
    expect(cleanText("👨‍👩‍👧 ok")).toBe("👨‍👩‍👧 ok");
    expect(cleanText("e" + "\u0301".repeat(50)).length).toBeLessThan(5);
  });
  it("над головой переносится по словам, слово без пробелов режется", () => {
    expect(wrap("Привет")).toEqual(["Привет"]);
    expect(wrap("Рождество Христово, всем мира и добра")).toEqual(["Рождество Христово, всем", "мира и добра"]);
    expect(wrap("а".repeat(50)).map((l) => l.length)).toEqual([24, 24, 2]);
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
  it("кадры идут кратно 16,7 мс: один шаг ничего не меняет, но плавность всё равно находится", () => {
    const screen = (cost: number) => Math.ceil(cost / 16.7) * 16.7;
    // видеочипу нужно 30 мс на полной чёткости: ровно при 1,75 кадр снова помещается в 16,7 мс
    expect(run(createPace(2.5), (d) => screen(30 * (d / 2.5) ** 2))).toBe(1.75);
    expect(run(createPace(2.5), (d) => screen(40 * (d / 2.5) ** 2))).toBe(1.5);
    expect(run(createPace(2.5), () => 33.4)).toBe(2.5);
  });
  it("снижение не помогло (энергосбережение) — возвращаем чёткость", () => expect(run(createPace(2), () => 33.3)).toBe(2));
  it("при долгих кадрах решает быстрее: 14 кадров, а не 30", () => {
    const p = createPace(2);
    for (let i = 0; i < 14; i++) p.frame(60);
    expect(p.dpr).toBe(1.75);
  });
  it("следующий вход начинает с подошедшей чёткости и за несколько входов возвращается к полной", () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    const enter = () => {
      const dpr = startDpr(2);
      keepDpr(dpr);
      return dpr;
    };
    expect(enter()).toBe(2);
    keepDpr(1.25);
    expect([enter(), enter(), enter(), enter()]).toEqual([1.5, 1.75, 2, 2]);
    vi.unstubAllGlobals();
  });
  it("безнадёжно медленно — сообщает", () => expect(run(createPace(2), () => 200)).toBe("slow"));
});

describe("сервер прогулки", () => {
  let relay: Awaited<ReturnType<typeof startRelay>>;
  beforeAll(async () => void (relay = await startRelay({ secret: SECRET, port: 0, keepMs: 50 })));
  afterAll(() => relay.close());

  const join = async (id: number, name = "", sees = false, { owns = 0, gold = false, hero = "a" } = {}) => {
    const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`);
    const got: FromRelay[] = [];
    let code = 0;
    ws.on("message", (d) => got.push(JSON.parse(d.toString())));
    ws.on("close", (c) => (code = c));
    await new Promise((r) => ws.once("open", r));
    ws.send(JSON.stringify(["t", createTicket({ id, name, sees, owns, gold }, SECRET), hero]));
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

  it("жёлтый свитер — только с отметкой в пропуске", async () => {
    const owner = await join(21, "", false, { gold: true, hero: "g" });
    const other = await join(22, "", false, { hero: "g" }); // чужой без отметки входит обычным парнем
    expect(other.got.find((m) => m.hi)!.v).toBeGreaterThanOrEqual(3);
    expect(other.got.find((m) => m.hi)!.all!.map((c) => c[1])).toEqual(["g"]);
    await expect.poll(() => owner.got.find((m) => m.in)?.in?.[1]).toBe("a");
    other.say(["h", "g"]); // и переодеться не может
    owner.say(["h", "b"]);
    await expect.poll(() => other.got.find((m) => m.h)?.h?.[1]).toBe("b");
    owner.say(["h", "g"]);
    await expect.poll(() => other.got.filter((m) => m.h).at(-1)?.h?.[1]).toBe("g");
    expect(owner.got.some((m) => m.h)).toBe(false);
    owner.ws.close();
    other.ws.close();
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

  it("чат: сообщение доходит до остальных чистым, слишком частые не проходят", async () => {
    const a = await join(11);
    const b = await join(12);
    expect(a.got.find((m) => m.hi)!.v).toBe(7);
    for (const bad of ["", "  \n ", "\u200b\u202e", 5, null, { a: 1 }]) a.say(["m", bad]);
    a.say(["m", " Всем\n\u202e привет! "]);
    await expect.poll(() => b.got.find((m) => m.m)?.m).toEqual([a.got.find((m) => m.hi)!.hi, "Всем привет!"]);
    a.say(["m", "ну ты бля даёшь"]); // брань сервер не передаёт
    await expect.poll(() => b.got.filter((m) => m.m).at(-1)!.m![1]).toBe("ну ты *** даёшь");
    for (let i = 0; i < 30; i++) a.say(["m", `спам ${i}`]);
    a.say(["p", 0]);
    await expect.poll(() => b.got.some((m) => m.p)).toBe(true);
    expect(b.got.filter((m) => m.m)).toHaveLength(8);
    expect(a.got.some((m) => m.m)).toBe(false); // себя не слышит
    a.ws.close();
    b.ws.close();
  });

  it("вещи: надеть можно только купленное, видят все — и кто вошёл позже", async () => {
    const a = await join(31, "", false, { owns: 5 });
    const b = await join(32);
    const me = a.got.find((m) => m.hi)!.hi!;
    a.say(["w", 7]);
    await expect.poll(() => b.got.find((m) => m.w)?.w).toEqual([me, 5]);
    b.say(["w", 7]); // ничего не покупал
    await expect.poll(() => a.got.find((m) => m.w)?.w?.[1]).toBe(0);
    for (const bad of [["w", "1"], ["w"], ["w", -1.5]]) a.say(bad);
    const c = await join(33);
    expect(c.got.find((m) => m.hi)!.all!.find(([id]) => id === me)![4]).toBe(5);
    a.say(["h", "f"]);
    await expect.poll(() => b.got.find((m) => m.h)?.h).toEqual([me, "f"]);
    for (const p of [a, b, c]) p.ws.close();
  });

  it("обнять можно только с согласия: приглашение видит один человек, объятие — все", async () => {
    const [a, b, c] = [await join(41), await join(42), await join(43)];
    const id = (p: typeof a) => p.got.find((m) => m.hi)!.hi!;
    b.say(["a", "yes", id(a)]); // никто не звал
    a.say(["a", "ask", id(a)]); // себя
    a.say(["a", "ask", 9999]);
    a.say(["a", "ask", id(b)]);
    await expect.poll(() => b.got.find((m) => m.a)?.a).toEqual([id(a), "ask", id(b)]);
    c.say(["a", "yes", id(a)]); // звали не его
    b.say(["a", "yes", id(a)]);
    for (const p of [a, b, c]) await expect.poll(() => p.got.some((m) => m.a?.[1] === "hug")).toBe(true);
    expect(c.got.filter((m) => m.a).map((m) => m.a)).toEqual([[id(b), "hug", id(a)]]);
    b.say(["a", "yes", id(a)]); // согласие действует один раз
    for (let i = 0; i < 20; i++) a.say(["a", "ask", id(c)]);
    a.say(["p", 0]);
    await expect.poll(() => c.got.some((m) => m.p)).toBe(true);
    expect(c.got.filter((m) => m.a?.[1] === "ask").length).toBeLessThanOrEqual(5);
    expect(a.got.filter((m) => m.a?.[1] === "hug")).toHaveLength(1);
    for (const p of [a, b, c]) p.ws.close();
  });

  it("издалека не обнять, даже если второй согласился", async () => {
    const [a, b] = [await join(51), await join(52)];
    const id = (p: typeof a) => p.got.find((m) => m.hi)!.hi!;
    a.say(["s", [1, 0, 0, 0, 0, 0, -1, 0]]);
    b.say(["s", [1, 900, 0, 0, 0, 0, -1, 0]]);
    a.say(["a", "ask", id(b)]);
    await expect.poll(() => b.got.some((m) => m.a)).toBe(true);
    b.say(["a", "yes", id(a)]);
    b.say(["p", 0]);
    await expect.poll(() => a.got.some((m) => m.p)).toBe(true);
    expect(a.got.some((m) => m.a)).toBe(false);
    for (const p of [a, b]) p.ws.close();
  });

  it("подарить можно только своё и с согласия; расписка годится одному человеку", async () => {
    const [a, b, c] = [await join(61, "", false, { owns: 2 }), await join(62), await join(63)];
    const id = (p: typeof a) => p.got.find((m) => m.hi)!.hi!;
    const deals = (p: typeof a) => p.got.flatMap((m) => (m.o ? [m.o] : []));
    b.say(["r", id(a), 1]); // ничего не дарили
    for (const bad of [[id(a), 2], [id(b), 1], [id(b), 8], [id(b), 3], [9999, 2]]) a.say(["o", ...bad]); // себе, чужую вещь, без кольца, две сразу, никому
    a.say(["w", 2]);
    a.say(["o", id(b), 2]);
    await expect.poll(() => deals(b)).toEqual([[id(a), id(b), 2, 1]]);
    c.say(["r", id(a), 1]); // дарили не ему
    b.say(["r", id(a), 1]);
    b.say(["r", id(a), 1]); // согласие действует один раз
    for (const p of [a, b, c]) await expect.poll(() => deals(p)).toEqual([[id(a), id(b), 2, 1], [id(a), id(b), 2, 2]]);
    await expect.poll(() => b.got.some((m) => m.g)).toBe(true);
    expect([...a.got, ...c.got].some((m) => m.g)).toBe(false);
    const receipt = b.got.find((m) => m.g)!.g!;
    expect(readGift(receipt, 62, SECRET)).toMatchObject({ bit: 2 });
    for (const [who, key, at] of [[61, SECRET, 0], [62, "d".repeat(40), 0], [62, SECRET, 2 * 86_400_000]] as const) expect(readGift(receipt, who, key, Date.now() + at)).toBeNull();
    expect(readTicket(receipt, SECRET)).toBeNull(); // войти по расписке нельзя
    // букет теперь у второго: он может его надеть и передарить, а новый человек видит его уже там
    const d = await join(64);
    const worn = new Map(d.got.find((m) => m.hi)!.all!.map((p) => [p[0], p[4]]));
    expect([worn.get(id(a)), worn.get(id(b))]).toEqual([0, 2]);
    for (const p of [a, b, c, d]) p.ws.close();
  });

  it("предложение: «нет» ничего не меняет, после «да» кольца у обоих; издалека не выйдет", async () => {
    const [a, b] = [await join(71, "", false, { owns: 1 }), await join(72)];
    const id = (p: typeof a) => p.got.find((m) => m.hi)!.hi!;
    const deals = (p: typeof a) => p.got.flatMap((m) => (m.o ? [m.o[3]] : []));
    a.say(["o", id(b), 8]);
    await expect.poll(() => deals(b)).toEqual([1]);
    b.say(["r", id(a), 0]);
    await expect.poll(() => deals(a)).toEqual([1, 0]);
    a.say(["o", id(b), 8]);
    a.say(["o", id(b), 0]); // передумал
    await expect.poll(() => deals(b)).toEqual([1, 0, 1, 0]);
    b.say(["r", id(a), 1]);
    a.say(["o", id(b), 8]);
    await expect.poll(() => deals(b)).toEqual([1, 0, 1, 0, 1]);
    b.say(["r", id(a), 1]);
    await expect.poll(() => deals(a).at(-1)).toBe(2);
    await expect.poll(() => b.got.some((m) => m.g)).toBe(true);
    const c = await join(73);
    expect(c.got.find((m) => m.hi)!.all!.map((p) => p[4])).toEqual([1, 1]);
    a.say(["s", [1, 0, 0, 0, 0, 0, -1, 0]]);
    b.say(["s", [1, 900, 0, 0, 0, 0, -1, 0]]);
    await expect.poll(() => c.got.flatMap((m) => m.s ?? []).length).toBe(2);
    a.say(["o", id(b), 8]);
    a.say(["p", 0]);
    await expect.poll(() => c.got.some((m) => m.p)).toBe(true);
    expect(c.got.some((m) => m.o)).toBe(false);
    for (const p of [a, b, c]) p.ws.close();
  });

  it("свет один на всех: виден каждому, новичку тоже; все ушли — снова горит", async () => {
    const a = await join(21);
    const b = await join(22);
    expect(a.got.find((m) => m.hi)!.l).toEqual([1, 1, 1]);
    for (const bad of [["l", 3, 0], ["l", -1, 0], ["l", 0, 2], ["l", "0", 0], ["l"]]) a.say(bad);
    a.say(["l", 1, 0]);
    for (const p of [a, b]) await expect.poll(() => p.got.filter((m) => m.l && !m.hi).map((m) => m.l)).toEqual([[1, 0, 1]]);
    const c = await join(23);
    expect(c.got.find((m) => m.hi)!.l).toEqual([1, 0, 1]);
    // щёлкают без остановки: лишнее не проходит, но у всех одинаково
    for (let i = 0; i < 30; i++) a.say(["l", 2, i % 2]);
    a.say(["p", 0]);
    await expect.poll(() => b.got.some((m) => m.p)).toBe(true);
    const last = (p: typeof a) => p.got.filter((m) => m.l).at(-1)!.l;
    expect(last(a)).toEqual(last(b));
    for (const p of [a, b, c]) p.ws.close();
    await new Promise((r) => setTimeout(r, 200));
    const d = await join(24);
    expect(d.got.find((m) => m.hi)!.l).toEqual([1, 1, 1]);
    d.ws.close();
  });

  it("самое длинное сообщение проходит целиком, даже из одних эмодзи", async () => {
    const a = await join(13);
    const b = await join(14);
    const long = "🎄".repeat(CHAT.max / 2); // поле ввода считает эмодзи за два знака
    a.say(["m", long]);
    await expect.poll(() => b.got.find((m) => m.m)?.m?.[1]).toBe(long);
    expect(a.code()).toBe(0);
    a.ws.close();
    b.ws.close();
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

describe("сад и конец улицы", () => {
  it("дальше 30 м человек виден на своём месте, а сервер принимает его числа", () => {
    for (const [x, z] of [[0, 0], [29.9, -29.9], [-41.5, -31.8], [-21.9, 47.5], [31, 63], [-0.6, 30], [-0.6, 30.1], [-0.6, 40], [-0.6, 40.1]])
      for (const yaw of [0, 3.1, -3.1]) {
        const row = pack(0, { ...STAND, x, z, yaw });
        expect(Math.max(Math.abs(row[1]), Math.abs(row[2]))).toBeLessThanOrEqual(3000);
        expect(Math.abs(row[4])).toBeLessThanOrEqual(100_000);
        const { pose } = unpack(row);
        expect([pose.x, pose.z, pose.yaw].map((v) => Math.round(v * 100) / 100)).toEqual([x, z, yaw].map((v) => (v === 0 ? expect.closeTo(0) : v)));
      }
    // возле зала всё как раньше: старые телефоны это понимают
    expect(pack(0, { ...STAND, x: 1, z: 2, yaw: 0.5 }).slice(1, 5)).toEqual([100, 200, 0, 50]);
  });
});

it("по сети доезжают и дальний край города, и пассажир машины", () => {
  const far = { x: 251.3, z: -243.7, feet: -0.4, yaw: 1.2, sit: 1, low: 0, pray: 0, hold: 0, kneel: 0, air: false, seat: PASSENGER + 1, out: 0 };
  const { pose } = unpack(pack(0, far));
  expect(pose.x).toBeCloseTo(far.x, 1);
  expect(pose.z).toBeCloseTo(far.z, 1);
  expect(pose.yaw).toBeCloseTo(far.yaw, 2);
  expect(pose.seat).toBe(PASSENGER + 1);
});

