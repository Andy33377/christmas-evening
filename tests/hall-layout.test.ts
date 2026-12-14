import { describe, expect, it } from "vitest";
import { PILLARS, PILLAR_SIZE, rotatePoint, SEATS, TABLES, TOTAL_SEATS, isKnownSeatId, seatId, CHAIR_SIZE, TABLE_SIZE, HALL } from "@/lib/hall-layout";

describe("hall layout", () => {
  it("has 13 tables × 12 seats = 156", () => {
    expect(TABLES).toHaveLength(13);
    expect(TOTAL_SEATS).toBe(156);
    expect(PILLARS).toHaveLength(4);
  });

  it("gives every seat a unique id and table numbers are unique", () => {
    expect(new Set(SEATS.map((s) => s.id)).size).toBe(156);
    expect(new Set(TABLES.map((t) => t.number)).size).toBe(TABLES.length);
  });

  it("numbers seats clockwise from the top-left chair, relative to the rotated table", () => {
    for (const t of TABLES) {
      // перевести стул в систему координат стола (снять поворот)
      const local = (n: number) => {
        const s = SEATS.find((x) => x.id === seatId(t.number, n))!;
        return rotatePoint(s.x - t.x, s.y - t.y, -t.rotation);
      };
      expect(local(1).dy).toBeLessThan(0);
      expect(local(1).dx).toBeLessThan(local(3).dx);
      expect(local(4).dx).toBeGreaterThan(0);
      expect(local(4).dy).toBeLessThan(local(6).dy);
      expect(local(7).dy).toBeGreaterThan(0);
      expect(local(7).dx).toBeGreaterThan(local(9).dx);
      expect(local(10).dx).toBeLessThan(0);
      expect(local(10).dy).toBeGreaterThan(local(12).dy);
    }
  });

  it("keeps every chair inside the hall and off the pillars", () => {
    const half = CHAIR_SIZE / 2;
    for (const s of SEATS) {
      expect(s.x - half).toBeGreaterThan(0);
      expect(s.y - half).toBeGreaterThan(0);
      expect(s.x + half).toBeLessThan(HALL.width);
      expect(s.y + half).toBeLessThan(HALL.height);
      for (const p of PILLARS) {
        const inside = s.x > p.x - half && s.x < p.x + PILLAR_SIZE + half && s.y > p.y - half && s.y < p.y + PILLAR_SIZE + half;
        expect(inside, `${s.id} on pillar`).toBe(false);
      }
    }
    for (const t of TABLES) {
      for (const p of PILLARS) {
        const d = Math.hypot(t.x - (p.x + PILLAR_SIZE / 2), t.y - (p.y + PILLAR_SIZE / 2));
        expect(d, `table ${t.number} vs pillar`).toBeGreaterThan(TABLE_SIZE / 2);
      }
    }
  });

  it("validates seat ids", () => {
    expect(isKnownSeatId("T06-S05")).toBe(true);
    expect(isKnownSeatId("T14-S01")).toBe(false);
    expect(isKnownSeatId("'; DROP TABLE")).toBe(false);
  });
});
