import { describe, expect, it } from "vitest";
import { SEATS, TABLES, TOTAL_SEATS, isKnownSeatId, seatId } from "@/lib/hall-layout";

describe("hall layout", () => {
  it("has 12 tables × 12 seats = 144", () => {
    expect(TABLES).toHaveLength(12);
    expect(TOTAL_SEATS).toBe(144);
  });

  it("gives every seat a unique id", () => {
    expect(new Set(SEATS.map((s) => s.id)).size).toBe(144);
  });

  it("numbers seats clockwise from the top-left chair", () => {
    const t = TABLES[0];
    const seat = (n: number) => SEATS.find((s) => s.id === seatId(1, n))!;
    // верх, слева направо
    expect(seat(1).y).toBeLessThan(t.y);
    expect(seat(1).x).toBeLessThan(seat(3).x);
    // правая сторона, сверху вниз
    expect(seat(4).x).toBeGreaterThan(t.x);
    expect(seat(4).y).toBeLessThan(seat(6).y);
    // низ, справа налево
    expect(seat(7).y).toBeGreaterThan(t.y);
    expect(seat(7).x).toBeGreaterThan(seat(9).x);
    // левая сторона, снизу вверх
    expect(seat(10).x).toBeLessThan(t.x);
    expect(seat(10).y).toBeGreaterThan(seat(12).y);
  });

  it("validates seat ids", () => {
    expect(isKnownSeatId("T06-S05")).toBe(true);
    expect(isKnownSeatId("T13-S01")).toBe(false);
    expect(isKnownSeatId("'; DROP TABLE")).toBe(false);
  });
});
