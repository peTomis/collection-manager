import { describe, expect, test } from "vitest";

import { squarify, squarifyWithCorner } from "@/lib/treemap";
import { collectionAt, largestShare, layoutTiles, valueMap, wholeBinder } from "@/lib/value-map";
import { binder, binderItem } from "./factories";
import { ItemType } from "@/types/mongodb";

describe("squarify", () => {
  test("fills the box with areas in proportion to the values", () => {
    const tiles = squarify(
      [1, 2, 3, 6].map((value) => ({ value, data: value })),
      { x: 0, y: 0, w: 120, h: 100 }
    );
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

  describe("with a corner node", () => {
    // Like a real binder: two sealed products, a long tail of cards and their group
    const values = [1053.8, 668.6, 293.63, 120, 110, 100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50, 48, 45, 42, 40, 38, 36];
    const box = { x: 10, y: 20, w: 800, h: 680 };
    const tiles = squarifyWithCorner(
      values.map((value) => ({ value, data: String(value) })),
      { value: 343.3, data: "rest" },
      box
    );

    test("puts it in the bottom right corner and the others in proportion, with no overlaps", () => {
      expect(tiles).toHaveLength(values.length + 1);
      const corner = tiles.find((t) => t.data === "rest")!;
      expect(corner.x + corner.w).toBeCloseTo(810);
      expect(corner.y + corner.h).toBeCloseTo(700);
      const total = values.reduce((s, v) => s + v, 343.3);
      for (const t of tiles) expect(t.w * t.h).toBeCloseTo((t.value / total) * 800 * 680, 6);
      for (let i = 0; i < tiles.length; i++)
        for (let j = i + 1; j < tiles.length; j++) {
          const [a, b] = [tiles[i], tiles[j]];
          const overlap = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-6;
          expect(overlap, `${a.data} and ${b.data}`).toBe(false);
        }
    });

    test("leaves no sliver", () => {
      for (const t of tiles) expect(Math.max(t.w / t.h, t.h / t.w), String(t.data)).toBeLessThan(4);
    });

    test("fills the box alone when it is the only node", () => {
      expect(squarifyWithCorner([], { value: 5, data: "rest" }, box)).toEqual([{ ...box, value: 5, data: "rest" }]);
    });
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
  test("up to 20 items each keep their own tile", () => {
    const items = [priced("a", 100, 50), priced("b", 50, 50), priced("c", 2, 1), priced("d", 1, 1, { quantity: 2 })];
    const [group] = valueMap([binder(items)], 29);
    expect(group.value).toBe(154);
    expect(group.tiles.map((t) => t.id)).toEqual(["a", "b", "c", "d"]);
    expect(group.tiles[0].change).toBeCloseTo(100);
  });

  test("past 20 items, the cheapest worth together up to 10% of the binder are grouped", () => {
    // 700 + 20 × 10 + 25 × 4 = 1000: the 25 cheapest make exactly 10%
    const items = [priced("big", 700, 700), ...Array.from({ length: 20 }, (_, i) => priced(`m${i}`, 10, 10)), ...Array.from({ length: 25 }, (_, i) => priced(`s${i}`, 4, 2))];
    const [group] = valueMap([binder(items)], 29);
    expect(group.tiles).toHaveLength(22);
    expect(group.tiles.at(-1)).toMatchObject({ id: "binder:rest", value: 100, then: 50, rest: { count: 25, sealed: false } });
  });

  test("items too small to see are grouped past the 10%", () => {
    const items = [priced("big", 1000, 1000), ...Array.from({ length: 300 }, (_, i) => priced(`s${i}`, 1, 1))];
    const [group] = valueMap([binder(items)], 29);
    expect(group.tiles.map((t) => t.id)).toEqual(["big", "binder:rest"]);
  });

  test("items too thin to read on screen move to the corner, smallest first", () => {
    // The demo's binder: one card is 94% of it and leaves the others a sliver
    const values = [1520.25, 26.66, 22.4, 18.9, 14.6, 4, 3, 2.5, 1.5, 0.84];
    const [group] = valueMap([binder(values.map((v, i) => priced(`c${i}`, v, v)))], 29);
    const box = { x: 0, y: 0, w: 440, h: 330 };
    const tiles = layoutTiles(group, box);
    const corner = tiles.at(-1)!;
    expect(corner.data.rest?.count).toBe(9);
    expect(corner.x + corner.w).toBeCloseTo(440);
    expect(corner.y + corner.h).toBeCloseTo(330);
    for (const t of tiles.slice(0, -1)) expect(Math.min(t.w, t.h)).toBeGreaterThanOrEqual(32);
    expect(tiles.reduce((s, t) => s + t.w * t.h, 0)).toBeCloseTo(440 * 330);
  });

  test("a single item too thin to read keeps its own tile, in the corner", () => {
    const [group] = valueMap([binder([priced("big", 1000, 1000), priced("small", 20, 20)])], 29);
    const tiles = layoutTiles(group, { x: 0, y: 0, w: 1000, h: 100 });
    expect(tiles.map((t) => t.data.id)).toEqual(["big", "small"]);
  });

  test("a binder as one tile, with its value, change and kind of items", () => {
    const [cards] = valueMap([binder([priced("a", 100, 50), priced("b", 20, 10, { quantity: 3 })])], 29);
    expect(wholeBinder(cards)).toMatchObject({ id: "binder:whole", whole: { count: 4, kind: "cards" }, value: 160, then: 80 });
    expect(wholeBinder(cards).change).toBeCloseTo(100);
    const [mixed] = valueMap([binder([priced("a", 100, 100), priced("s", 50, 50, { type: ItemType.SEALED })])], 29);
    expect(wholeBinder(mixed).whole?.kind).toBe("items");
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
