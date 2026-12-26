import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import type { Janitor, Source } from "@/components/janitor";
import type { Others } from "@/components/others";
import type { Online } from "@/lib/online/client";
import { pack, unpack, type FromRelay, type Pose } from "@/lib/online/protocol";
import { createTicket } from "@/lib/online/ticket";
import { startRelay } from "../server/online/relay.mjs";

const SECRET = "s".repeat(40);
const STAND: Pose = { x: 0, z: 0, feet: 0, yaw: 0, sit: 0, low: 0, pray: 0, hold: 0, kneel: 0, air: false, seat: -1, out: 0 };
const link = vi.hoisted(() => ({ port: 0, ticket: "" }));
vi.mock("@/lib/telegram/webapp-client", () => ({ tmaFetch: async () => ({ ok: true, json: async () => ({ url: `ws://127.0.0.1:${link.port}`, ticket: link.ticket }) }) }));

let relay: Awaited<ReturnType<typeof startRelay>>;
const phones: { online: Online; stop: () => void }[] = [];
beforeAll(async () => {
  relay = await startRelay({ secret: SECRET, port: 0, keepMs: 30 });
  link.port = relay.port;
  vi.stubGlobal("document", { hidden: false, addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal("WebSocket", WebSocket);
  vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal("Audio", function () {
    return { play: async () => {}, pause() {} };
  });
});
afterAll(() => relay.close());
afterEach(async () => {
  for (const p of phones.splice(0)) p.stop();
  await new Promise((r) => setTimeout(r, 120)); // пустой зал всё забыл
});

/** Настоящий телефон без картинки: свои двери, стулья и свет, своя связь */
async function phone(id: number, before?: (walk: typeof import("@/lib/walk")) => void) {
  vi.resetModules();
  const walk = await import("@/lib/walk");
  const { roomLights } = await import("@/components/room-light");
  const { createShared } = await import("@/components/shared");
  const music = await import("@/components/app/music");
  const { joinHall } = await import("@/lib/online/client");
  const { PARTS } = await import("@/lib/rooms");
  (["corridor", ...PARTS] as const).forEach(walk.openPart);
  const screen = { slide: 0, party: 0 };
  const loads: Others["loads"] = new Map();
  const npcs = [0, 1].map(() => ({ source: null as Source | null, waited: 0, at: { ...STAND, x: id } }));
  const locals = npcs.map((n) => ({ follow: (s: Source | null) => void (n.source = s), pose: () => n.at, load: () => null, drop() {}, wait: (s: number) => void (n.waited = s) })) as unknown as Janitor[];
  const heard: string[] = [];
  const shared = createShared({
    things: { slide: (v?: number) => (screen.slide = v ?? screen.slide), party: (v?: number) => (screen.party = v ?? screen.party) } as never,
    others: { loads } as Others, locals, onDoor: () => heard.push("дверь"), onMoved: () => {}, onTaken: () => heard.push("занят"), onRush: (key, value) => heard.push(`${key}=${value}`), onCameras: (rows) => heard.push(...rows.filter(([key]) => key >= 920).map(([key, value]) => `камера ${key}=${value}`)),
  });
  before?.(walk);
  link.ticket = createTicket({ id, name: "", sees: false }, SECRET);
  const online = joinHall({ hero: "a", onCount() {}, onServer() {}, onHear() {}, onAct() {}, onDeal() {}, onGift() {}, onLamps() {}, onWorld: shared.onWorld, onChange() {} });
  const timer = setInterval(() => shared.step(online, performance.now(), 16), 16);
  const me = { online, music, walk, roomLights, screen, loads, npcs, heard, stop: () => (clearInterval(timer), online.leave()) };
  phones.push(me);
  await expect.poll(() => online.shared).toBe(true);
  return me;
}
type Phone = Awaited<ReturnType<typeof phone>>;
const chair = (p: Phone, i = 3) => p.walk.LOOSE[i];
const spot = (p: Phone, i = 3) => { const { x, z, yaw, y } = chair(p, i); return [x, z, yaw, y].map((v) => Math.round(v * 50) / 50 + 0); };

describe("одна церковь на всех", () => {
  it("дверь, свет, слайд и огни: изменил один — видят все, и тот, кто вошёл позже", async () => {
    const [a, b] = [await phone(1), await phone(2)];
    const key = a.walk.DOORS.find((d) => !d.open)!.key;
    a.walk.setDoor(key, true);
    b.roomLights.set("Столовая", false);
    Object.assign(b.screen, { slide: 2, party: 1 });
    const { LIGHTS } = await import("@/lib/rooms");
    a.roomLights.set(LIGHTS[1], false);
    await expect.poll(() => b.walk.doorOpen(key)).toBe(true);
    expect(b.heard).toEqual(["дверь"]);
    await expect.poll(() => [a.screen, b.roomLights.on(LIGHTS[1])]).toEqual([{ slide: 2, party: 1 }, false]);
    const c = await phone(3);
    expect([c.walk.doorOpen(key), c.roomLights.on(LIGHTS[1]), c.screen]).toEqual([true, false, { slide: 2, party: 1 }]);
    expect(c.heard).toEqual([]);
    b.walk.setDoor(key, false, true); // хлопнул другой
    await expect.poll(() => [a, c].map((p) => p.walk.doorOpen(key))).toEqual([false, false]);
    expect(a.walk.DOORS.find((d) => d.key === key)!.slam).toBe(true);
  });

  it("одну дверь толкают вдвоём без остановки: в конце она у всех в одном положении и своя не дёргается назад", async () => {
    const [a, b] = [await phone(1), await phone(2)];
    const key = a.walk.DOORS[4].key;
    for (let i = 0; i < 12; i++) {
      a.walk.setDoor(key, !a.walk.doorOpen(key));
      if (i % 3 === 0) b.walk.setDoor(key, !b.walk.doorOpen(key));
      await new Promise((r) => setTimeout(r, 25));
    }
    await new Promise((r) => setTimeout(r, 250));
    expect(a.walk.doorOpen(key)).toBe(b.walk.doorOpen(key));
    // один открыл и сразу закрыл: своё эхо «открыто» дверь обратно не распахивает
    const seen: boolean[] = [];
    a.walk.setDoor(key, true);
    await new Promise((r) => setTimeout(r, 17));
    a.walk.setDoor(key, false);
    for (let i = 0; i < 20; i++) {
      seen.push(a.walk.doorOpen(key));
      await new Promise((r) => setTimeout(r, 5));
    }
    expect(seen).not.toContain(true);
  });

  it("стулья одни на всех: сдвинутый едет, вошедший позже видит то же", async () => {
    const [a, b] = [await phone(1), await phone(2)];
    a.walk.putChair(chair(a), { x: chair(a).x + 0.4, z: chair(a).z + 0.3, yaw: chair(a).yaw + 0.5 });
    a.walk.putChair(chair(a, 40), { x: chair(a, 40).x + 0.3 });
    await expect.poll(() => spot(b)).toEqual(spot(a));
    await expect.poll(() => spot(b, 40)).toEqual(spot(a, 40));
    const c = await phone(3);
    expect([spot(c), spot(c, 40)]).toEqual([spot(a), spot(a, 40)]);
    // поставили на место — у остальных он ровно на своём месте, без сантиметров от округления
    b.walk.putChair(chair(b), { ...chair(b).home });
    await expect.poll(() => [chair(a).x, chair(a).z, chair(c).x]).toEqual([chair(a).home.x, chair(a).home.z, chair(a).home.x]);
    // толкают один и тот же стул с двух сторон
    for (let i = 0; i < 10; i++) {
      a.walk.putChair(chair(a), { x: chair(a).x + 0.05 });
      b.walk.putChair(chair(b), { z: chair(b).z + 0.05 });
      await new Promise((r) => setTimeout(r, 30));
    }
    await new Promise((r) => setTimeout(r, 900));
    // по сети стулья ходят с точностью до сантиметра
    for (const p of [b, c]) expect(Math.hypot(chair(p).x - chair(a).x, chair(p).z - chair(a).z)).toBeLessThan(0.015);
  });

  it("все ушли — к следующему приходу стулья снова в рядах", async () => {
    const a = await phone(1);
    a.walk.putChair(chair(a), { x: chair(a).x + 0.4 });
    await new Promise((r) => setTimeout(r, 300));
    a.stop();
    await new Promise((r) => setTimeout(r, 200));
    const b = await phone(2);
    await new Promise((r) => setTimeout(r, 300));
    expect(b.walk.astray(chair(b))).toBe(false);
    const c = await phone(3);
    expect(c.walk.astray(chair(c))).toBe(false);
  });

  it("стул в чужих руках не взять; вышел с ним — стул встаёт на пол", async () => {
    const [a, b] = [await phone(1), await phone(2)];
    a.online.send({ ...STAND, x: 1.6, z: 1.8 });
    expect(a.walk.takeChair(chair(a))).toBe(true);
    await expect.poll(() => b.loads.get(a.online.me!)).toBe(chair(b));
    expect(b.walk.takeChair(chair(b))).toBe(false);
    // взяли разом: стул у того, кого сервер услышал первым
    a.walk.takeChair(chair(a, 60));
    a.stop();
    await expect.poll(() => b.loads.size).toBe(0);
    await expect.poll(() => spot(b)).toEqual([1.6, 1.18, 0, 0]);
    const c = await phone(3);
    b.walk.takeChair(chair(b, 60));
    c.walk.takeChair(chair(c, 60));
    await expect.poll(() => [b, c].filter((p) => p.walk.heldChair()).length).toBe(1);
    await expect.poll(() => [...b.heard, ...c.heard]).toEqual(["занят"]);
  });

  it("связь моргнула у одного: его двери и стулья остаются как были", async () => {
    const a = await phone(1, (walk) => {
      walk.setDoor(walk.DOORS[4].key, true);
      walk.putChair(walk.LOOSE[3], { z: walk.LOOSE[3].z + 0.3 });
    });
    const b = await phone(2);
    await expect.poll(() => [b.walk.doorOpen(b.walk.DOORS[4].key), spot(b)]).toEqual([true, spot(a)]);
    expect(a.walk.astray(chair(a))).toBe(true);
  });

  it("музыка и бубенцы командой доходят до всех, и до того, кто начал", async () => {
    const [a, b] = [await phone(1), await phone(2)];
    a.online.flag(911, 0);
    a.online.flag(910, 1);
    b.online.flag(912, 1);
    for (const p of [a, b]) await expect.poll(() => p.heard).toEqual(["911=0", "910=1", "912=1"]);
    // музыку выключил один: тихо у всех, и у вошедшего позже
    a.music.hallMusic(0);
    await expect.poll(() => b.music.hallMusic()).toBe(0);
    const c = await phone(3);
    expect([c.music.hallMusic(), c.heard]).toEqual([0, []]);
    c.music.hallMusic(1);
    await expect.poll(() => [a, b].map((p) => p.music.hallMusic())).toEqual([1, 1]);
  });

  it("дядя Коля один на всех: ведёт один телефон, ушёл — ведёт другой", async () => {
    const [a, b] = [await phone(1), await phone(2)];
    await expect.poll(() => [a.online.host, b.online.host]).toEqual([a.online.me, a.online.me]);
    await expect.poll(() => [a.npcs[0].source === null, !!b.npcs[0].source]).toEqual([true, true]);
    await expect.poll(() => b.npcs[0].source!.pose(performance.now())?.pose.x).toBe(1);
    b.npcs[1].source!.call(4);
    await expect.poll(() => a.npcs[1].waited).toBe(4);
    a.stop();
    await expect.poll(() => [b.online.host === b.online.me, b.npcs[0].source]).toEqual([true, null]);
  });
});

describe("сервер: общие вещи", () => {
  const join = async (id: number) => {
    const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`);
    const got: FromRelay[] = [];
    let code = 0;
    ws.on("message", (d) => got.push(JSON.parse(d.toString())));
    ws.on("close", (c) => (code = c));
    await new Promise((r) => ws.once("open", r));
    ws.send(JSON.stringify(["t", createTicket({ id, name: "", sees: false }, SECRET), "a"]));
    await expect.poll(() => got.some((m) => m.hi)).toBe(true);
    return { ws, got, say: (m: unknown) => ws.send(JSON.stringify(m)), code: () => code };
  };
  it("чепуху и чужого дядю Колю не принимает", async () => {
    const [a, b] = [await join(1), await join(2)];
    for (const bad of [["f", -1, 1], ["f", 1000, 1], ["f", 1, 1.5], ["c", 5], ["c", [[1, 2]]], ["c", [[5000, 0, 0, 0, 0, 0]]], ["c", [[1, 0, 0, 0, 0, 9]]], ["k", "1"], ["k", 1, 1], ["n", [pack(0, STAND), pack(0, STAND)]], ["q", 0, 99]]) a.say(bad);
    a.say(["p", 0]);
    await expect.poll(() => b.got.some((m) => m.p)).toBe(true);
    expect(b.got.filter((m) => m.f && !m.hi || m.c && !m.hi || m.k && !m.hi || m.n || m.q)).toEqual([]);
    expect(a.code()).toBe(0);
    a.say(["y"]);
    await expect.poll(() => b.got.at(-1)?.host).toBeTruthy();
    a.say(["n", [pack(0, { ...STAND, x: 2, seat: 813 }), pack(0, STAND)]]);
    await expect.poll(() => b.got.find((m) => m.n && !m.hi)?.n?.map((r) => unpack(r).pose.seat)).toEqual([813, -1]);
    for (const p of [a, b]) p.ws.close();
  });
});
