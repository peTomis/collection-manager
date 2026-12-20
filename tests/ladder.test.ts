import { describe, expect, test } from "vitest";

import { ladderOrder, ladderPosition, ladderSummary, rung } from "@/lib/ladder";
import { historicPrice, wishlistItem } from "./factories";
import { WishlistItem } from "@/types/mongodb";

// A wishlist item priced `then` 30 days ago and `now` today
const moving = (id: string, now: number, then: number, target?: number): WishlistItem => ({
  ...wishlistItem(now, target),
  _id: id,
  historicPrice: historicPrice({ price: now, prices1m: [then, ...Array.from({ length: 29 }, () => now)] }),
});

describe("rung", () => {
  test("measures the distance from the target today and 30 days ago", () => {
    const r = rung(110, 100, 120)!;
    expect(r.now).toBeCloseTo(10);
    expect(r.was).toBeCloseTo(20);
    expect(r.closer).toBe(true);
    expect(r.moved).toBeCloseTo(10);
    expect(r.hit).toBe(false);
  });

  test("an item that dropped to its target crossed into the buy zone", () => {
    const r = rung(95, 100, 105)!;
    expect(r.hit).toBe(true);
    expect(r.crossed).toBe(true);
    expect(r.closer).toBe(false);
    expect(rung(95, 100, 90)!.crossed).toBe(false);
  });

  test("no rung without a target or a price; no history counts as no move", () => {
    expect(rung(10, undefined, 10)).toBeNull();
    expect(rung(0, 10, 10)).toBeNull();
    expect(rung(12, 10, 0)!.moved).toBe(0);
  });
});

test("the axis clamps prices beyond its ends", () => {
  expect(ladderPosition(-10)).toBe(0);
  expect(ladderPosition(-50)).toBe(0);
  expect(ladderPosition(35)).toBe(100);
  expect(ladderPosition(0)).toBeCloseTo(22.22, 1);
});

test("the summary lists the buy zone and the items that moved closer, most first", () => {
  const items = [moving("a", 9, 12, 10), moving("b", 11, 12, 10), moving("c", 11, 15, 10), moving("d", 13, 12, 10), moving("e", 5, 5)];
  const { inZone, closer } = ladderSummary(items);
  expect(inZone.map((i) => i._id)).toEqual(["a"]);
  expect(closer.map((i) => i._id)).toEqual(["c", "b"]);
});

test("the ladder puts the nearest to the target first, items without a target last", () => {
  const rungs = [rung(130, 100, 130), null, rung(95, 100, 95), rung(103, 100, 103)];
  expect(rungs.sort(ladderOrder).map((r) => r && Math.round(r.now))).toEqual([3, -5, 30, null]);
});
