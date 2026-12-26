import { describe, expect, it } from "vitest";
import { CAMERA_FLAG, cameraMark, CAMERAS, FILM, FRAMES, holderOf, inShot } from "@/lib/game/camera";
import { begin, advance, goals } from "@/lib/game/errand-run";
import { SCENES, BACKDROPS, heard, lineMs, LINES, REEL, TRIM, trimmed, WASTE } from "@/lib/game/studio";
import { doorFlags, roomFlags } from "@/lib/online/world";

describe("камера студии", () => {
  it("видит то, что в середине кадра и недалеко", () => {
    const eye = { x: 0, y: 1.6, z: 0 };
    const look = { x: 0, y: 0, z: -1 };
    expect(inShot(eye, look, { x: 0.4, y: 1.4, z: -3 })).toBe(true);
    expect(inShot(eye, look, { x: 0, y: 1.6, z: 3 })).toBe(false); // за спиной
    expect(inShot(eye, look, { x: 2.5, y: 1.6, z: -3 })).toBe(false); // сбоку
    expect(inShot(eye, look, { x: 0, y: 1.6, z: -FILM.far - 1 })).toBe(false);
  });

  it("по номеру в общих вещах видно, у кого камера и в руке ли она", () => {
    expect(holderOf(0, [1, 2])).toBeNull();
    expect(holderOf(null, [1, 2])).toBeNull();
    expect(holderOf(cameraMark(7, true), [3, 7])).toEqual({ id: 7, hand: true });
    expect(holderOf(cameraMark(7, false), [3, 7])).toEqual({ id: 7, hand: false });
    // ушёл с камерой — она снова на столе
    expect(holderOf(cameraMark(7, true), [3])).toBeNull();
  });

  it("номера помещаются в сообщение сервера и не задевают чужие", () => {
    for (let id = 1; id < 400; id++) for (const hand of [true, false]) expect(cameraMark(id, hand)).toBeLessThanOrEqual(99);
    expect(CAMERA_FLAG + CAMERAS.length).toBeLessThanOrEqual(1000);
    const used = [...doorFlags, ...roomFlags({ on: () => true, set: () => {} })].map((f) => f.key);
    expect(Math.max(...used)).toBeLessThan(CAMERA_FLAG);
  });

  it("запись целиком помещается на свою картинку", () => {
    expect(FRAMES % FILM.cols).toBe(0);
    // пять записей занимают меньше 25 МБ памяти телефона
    expect(FILM.clips * FRAMES * FILM.w * FILM.h * 4).toBeLessThan(25e6);
  });
});

describe("задания Эдика", () => {
  it("репортаж: камера, три места в любом порядке и показать запись", () => {
    let run = advance(advance(begin("report")!, 0)!, 0)!;
    expect(goals(run)).toHaveLength(3);
    for (const i of [2, 0, 1]) run = advance(run, i)!;
    expect(goals(run)).toEqual([{ i: 0, at: "edik" }]);
    expect(advance(run, 0)).toBeNull();
  });

  it("музыку обрезают под ролик, а не как попало", () => {
    expect(trimmed(TRIM.goal)).toBe(true);
    expect(trimmed(1)).toBe(false);
    expect(trimmed(0.5)).toBe(false);
    expect(new Set([...REEL, ...WASTE].map((s) => s.id)).size).toBe(REEL.length + WASTE.length);
  });

  it("голос отличается от тишины и ровного шума", () => {
    const silence = Array(100).fill(0.002);
    const hum = Array.from({ length: 100 }, (_, i) => 0.05 + (i % 3) * 0.004);
    const voice = Array.from({ length: 100 }, (_, i) => (i % 10 < 5 ? 0.12 : 0.01));
    expect(heard([])).toBe(false);
    expect(heard(silence)).toBe(false);
    expect(heard(hum)).toBe(false);
    expect(heard(voice)).toBe(true);
    for (const l of LINES) expect(lineMs(l.text)).toBeLessThan(6000);
  });

  it("у каждой сцены есть свой фон", () => {
    for (const s of SCENES) expect(BACKDROPS[s.back]).toBeTruthy();
  });
});
