import { describe, expect, test } from "vitest";

import { squarify } from "@/lib/treemap";
import { collectionAt, largestShare, valueMap } from "@/lib/value-map";
import { binder, binderItem } from "./factories";
import { ItemType } from "@/types/mongodb";

describe("squarify", () => {
  test("fills the box with areas in proportion to the values", () => {
    const tiles = squarify([1, 2, 3, 6].map((value) => ({ value, data: value })), { x: 0, y: 0, w: 120, h: 100 });
    expect(tiles).toHaveLength(4);
    const area = tiles.reduce((s, t) => s + t.w * t.h, 0);
    expect(area).toBeCloseTo(12000);
    for (const t of tiles) {
      expect(t.w * t.h).toBeCloseTo((t.value / 12) * 12000);
      expect(t.x).toBeGreaterThanOrEqual(-1e-9);
      expect(t.x + t.w).toBeLessThanOrEqual(120 + 1e-9);
      expect(t.y + t.h).toBeLessThanOrEqual(100 + 1e-9);
    }
    // Largest first, in the top left corner
    expect(tiles[0]).toMatchObject({ value: 6, x: 0, y: 0 });
  });

  test("leaves out empty values and empty boxes", () => {
    expect(squarify([{ value: 0, data: 1 }], { x: 0, y: 0, w: 10, h: 10 })).toEqual([]);
    expect(squarify([{ value: 1, data: 1 }], { x: 0, y: 0, w: 0, h: 10 })).toEqual([]);
  });
});

// A card worth `now` today and `then` at the start of its month
const priced = (id: string, now: number, then: number, fields: Parameters<typeof binderItem>[0] = {}) =>
  binderItem({ _id: id, price: now, prices1m: [then, ...Array.from({ length: 29 }, () => now)], ...fields });

describe("valueMap", () => {
  test("keeps the largest items and groups the small ones", () => {
    const items = [priced("a", 100, 50), priced("b", 50, 50), priced("c", 2, 1), priced("d", 1, 1, { quantity: 2 })];
    const [group] = valueMap([binder(items)], 29);
    expect(group.value).toBe(154);
    expect(group.tiles.map((t) => t.id)).toEqual(["a", "b", "binder:rest"]);
    expect(group.tiles[0].change).toBeCloseTo(100);
    expect(group.tiles[2]).toMatchObject({ rest: { count: 3, sealed: false }, value: 4, then: 3 });
  });

  test("a single small item keeps its own tile, missing items and empty binders are left out", () => {
    const groups = valueMap([binder([priced("a", 100, 100), priced("b", 1, 1), priced("c", 9, 9, { owned: false })]), binder([], { _id: "empty" })], 29);
    expect(groups).toHaveLength(1);
    expect(groups[0].tiles.map((t) => t.id)).toEqual(["a", "b"]);
  });

  test("the largest item's share of the collection", () => {
    const groups = valueMap([binder([priced("a", 75, 75), priced("b", 25, 25)])], 29);
    expect(largestShare(groups)).toMatchObject({ share: 0.75 });
  });
});

test("the collection on a past day, at that day's prices", () => {
  const items = [priced("a", 100, 50, { quantity: 2 }), priced("s", 30, 40, { type: ItemType.SEALED })];
  expect(collectionAt([binder(items)], 0)).toEqual({ cards: 200, sealed: 30 });
  expect(collectionAt([binder(items)], 29)).toEqual({ cards: 100, sealed: 40 });
});
