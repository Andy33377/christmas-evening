import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { dealPose, GIFT_GAP } from "@/components/gift";
import { afterGift, dealMs, type Deal } from "@/lib/online/deal";
import { GEAR, PROPOSE } from "@/lib/shop/items";

const [me, pal] = [{ x: 2, z: 3, feet: 0 }, { x: 2, z: 3 - GIFT_GAP, feet: 0 }];
const deal = (item: number, state: Deal["state"]): Deal => ({ item, state, asked: 0, at: state === "ask" ? 0 : 5000 });
const give = (d: Deal, t: number) => dealPose(d, "give", t, me, 0, pal);
const take = (d: Deal, t: number) => dealPose(d, "take", t, pal, Math.PI, me);

describe("подарок и предложение", () => {
  it("предлагают на одном колене с открытой коробочкой и ждут так до ответа", () => {
    expect(give(deal(PROPOSE, "ask"), 0).kneel).toBe(0);
    for (const t of [2500, 30_000]) expect(give(deal(PROPOSE, "ask"), t)).toMatchObject({ kneel: 1, knee: 1, box: { open: 1, ring: true } });
    expect(take(deal(PROPOSE, "ask"), 2500).shake).toBeUndefined();
  });
  it("после «да» берут за руку, кольцо уходит из коробочки, к концу все стоят", () => {
    const d = deal(PROPOSE, "yes");
    expect(give(d, 6300)).toMatchObject({ kneel: 1, box: { ring: false } });
    expect(give(d, 6300).shake!.k).toBe(1);
    expect(take(d, 6300).shake!.k).toBe(1);
    const end = give(d, 5000 + dealMs(d));
    expect([end.kneel, end.shake, end.box]).toEqual([0, undefined, undefined]);
  });
  it("после «нет» коробочку убирают и встают", () => expect(give(deal(PROPOSE, "no"), 5000 + dealMs(deal(PROPOSE, "no")))).toMatchObject({ kneel: 0, box: undefined }));
  it("подарок передают из руки в руку: в этот миг ладони рядом", () => {
    for (const [item, hand] of [[GEAR.bouquet, "L"], [GEAR.sparkler, "R"], [GEAR.ring, "R"]] as const) {
      const d = deal(item, "yes");
      const [a, b] = [give(d, 5800).grasp!, take(d, 5800).grasp!];
      expect([a.k[hand], b.k[hand]]).toEqual([1, 1]);
      const there = b[hand].clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI).add(new THREE.Vector3(pal.x, 0, pal.z));
      expect(a[hand].clone().add(new THREE.Vector3(me.x, 0, me.z)).distanceTo(there)).toBeLessThan(0.16);
      expect(give(d, 5000 + dealMs(d)).grasp!.k[hand]).toBe(0);
    }
  });
  it("подаренное уходит от хозяина, а после предложения кольца у обоих", () => {
    expect([afterGift("give", 2, 7), afterGift("take", 2, 1)]).toEqual([5, 3]);
    expect([afterGift("give", PROPOSE, 0), afterGift("take", PROPOSE, 0)]).toEqual([1, 1]);
  });
});
