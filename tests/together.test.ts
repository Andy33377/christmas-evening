import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEEDS, isDeed, SECRET, STORY, EXTRA, TEAM, TRY_OUT } from "@/lib/game/rules";
import { RUSH, togetherNow, type Guest } from "@/lib/game/together";
import { RACE } from "@/lib/game/things";
import { SEATS } from "@/lib/hall-layout";
import { ERRANDS, quests } from "@/lib/game/errands";

const at = (x: number, more: Partial<Guest> = {}): Guest => ({ x, z: 0, feet: 0, pray: 0, seat: -1, ...more });

describe("задания вместе", () => {
  it("молитва засчитывается, когда рядом молятся трое", () => {
    const pray = { pray: 1 };
    expect(togetherNow(at(0, pray), [at(1, pray), at(2, pray)])).toEqual(["tpray"]);
    expect(togetherNow(at(0, pray), [at(1, pray), at(2)])).toEqual([]);
    expect(togetherNow(at(0), [at(1, pray), at(2, pray)])).toEqual([]);
    expect(togetherNow(at(0, pray), [at(1, pray), at(20, pray)])).toEqual([]); // далеко
    expect(togetherNow(at(0, pray), [at(1, pray), at(2, { ...pray, feet: -4 })])).toEqual([]); // на другом этаже
  });
  it("за одним столом сидят четверо", () => {
    const mine = SEATS.flatMap((s, i) => (s.tableNumber === SEATS[0].tableNumber ? [i] : []));
    const other = SEATS.findIndex((s) => s.tableNumber !== SEATS[0].tableNumber);
    const sit = (list: number[]) => list.map((seat) => at(0, { seat }));
    expect(togetherNow(at(0, { seat: mine[0] }), sit(mine.slice(1, 4)))).toEqual(["ttable"]);
    expect(togetherNow(at(0, { seat: mine[0] }), sit([mine[1], mine[2], other]))).toEqual([]);
    expect(togetherNow(at(0), sit(mine.slice(0, 4)))).toEqual([]); // сам стоит
    expect(togetherNow(at(0, { seat: 900 }), sit([901, 902, 903]))).toEqual([]); // скамьи — не стол
  });
  it("у каждого задания есть награда, номера бубенцов не пересекаются с другими вещами", () => {
    for (const q of [...STORY, ...EXTRA, ...TEAM, ...SECRET, ...TRY_OUT, ...quests(ERRANDS)]) for (const p of q.parts) expect(isDeed(p)).toBe(true);
    expect(new Set([...STORY, ...EXTRA, ...TEAM, ...SECRET, ...TRY_OUT, ...quests(ERRANDS)].flatMap((q) => q.parts)).size).toBe(Object.keys(DEEDS).length);
    expect(RUSH.bell).toBeGreaterThan(RUSH.start);
    expect(RUSH.bell + RACE.bells.length).toBeLessThan(1000);
  });
});

describe("музыка в общем зале", () => {
  const store = new Map<string, string>();
  const sound = { paused: true, currentTime: 0, duration: 100, loop: false, volume: 1, play: async () => void (sound.paused = false), pause: () => void (sound.paused = true) };
  beforeEach(() => {
    vi.resetModules();
    store.clear();
    Object.assign(sound, { paused: true, currentTime: 0 });
    vi.stubGlobal("Audio", function () { return sound; });
    vi.stubGlobal("window", { addEventListener() {}, removeEventListener() {} });
    vi.stubGlobal("document", { hidden: false, addEventListener() {} });
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  });
  const tick = () => new Promise((r) => setTimeout(r, 0));

  it("выключил один — молчит у меня, включили — играет с того же места, что у всех", async () => {
    const m = await import("@/components/app/music");
    m.autoplayMusic();
    await tick();
    expect(sound.paused).toBe(false);
    expect(m.hallMusic()).toBe(1);
    m.hallMusic(1);
    expect(Math.abs(sound.currentTime - ((Date.now() / 1000) % 100))).toBeLessThan(0.5);
    m.hallMusic(0);
    expect([sound.paused, m.hallMusic()]).toEqual([true, 0]);
    sound.currentTime = 0;
    m.hallMusic(1);
    await tick();
    expect(sound.paused).toBe(false);
    expect(Math.abs(sound.currentTime - ((Date.now() / 1000) % 100))).toBeLessThan(0.5);
    // вышел из зала, где было тихо, — дома музыка снова своя
    m.hallMusic(0);
    m.leaveHallMusic();
    await tick();
    expect([sound.paused, m.hallMusic()]).toEqual([false, 1]);
  });
  it("кто выключил музыку у себя раньше, тому зал её не включает", async () => {
    store.set("musicOff", "1");
    const m = await import("@/components/app/music");
    m.autoplayMusic();
    m.hallMusic(0);
    m.hallMusic(1);
    await tick();
    expect(sound.paused).toBe(true);
    m.leaveHallMusic();
    expect(store.get("musicOff")).toBe("1");
  });
  it("за роялем музыка молчит, даже если её включили в зале", async () => {
    const m = await import("@/components/app/music");
    m.autoplayMusic();
    await tick();
    const back = m.quietMusic();
    m.hallMusic(0);
    m.hallMusic(1);
    await tick();
    expect(sound.paused).toBe(true);
    back();
    await tick();
    expect(sound.paused).toBe(false);
  });
});
