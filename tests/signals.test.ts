import { expect, test } from "vitest";

import { grailsAtTarget, nearestSet, topGainer } from "@/lib/signals";
import { binder, binderItem, card, historicPrice, set, wishlist, wishlistItem } from "./factories";
import { WishlistItem } from "@/types/mongodb";

const month = (then: number, now: number) => [then, ...Array.from({ length: 29 }, () => now)];

test("grails at target: those that crossed this month come first", () => {
  const already: WishlistItem = { ...wishlistItem(9, 10), _id: "already", historicPrice: historicPrice({ price: 9, prices1m: month(9, 9) }) };
  const crossed: WishlistItem = { ...wishlistItem(9, 10), _id: "crossed", historicPrice: historicPrice({ price: 9, prices1m: month(12, 9) }) };
  const above: WishlistItem = { ...wishlistItem(11, 10), _id: "above" };
  const result = grailsAtTarget([wishlist([already, above, crossed])]);
  expect(result.items.map((i) => i._id)).toEqual(["crossed", "already"]);
  expect(result.crossed).toBe(1);
});

test("the set binder nearest to complete, with its linked wishlist", () => {
  const cards = (n: number) => Array.from({ length: n }, (_, i) => binderItem({ _id: `c${i}`, item: card({ number: i + 1 }) }));
  const half = binder(cards(51), { _id: "half", set: "base" as never, wishlist: "gaps" });
  const little = binder(cards(10), { _id: "little", set: "base" as never });
  const full = binder(cards(102), { _id: "full", set: "base" as never });
  const result = nearestSet([little, half, full], [set()], [{ ...wishlist([]), _id: "gaps", name: "Base Set gaps" }]);
  expect(result?.binder._id).toBe("half");
  expect(result?.missing).toBe(51);
  expect(result?.wishlist?.name).toBe("Base Set gaps");
  expect(nearestSet([full], [set()], [])).toBeNull();
  expect(nearestSet([binder([], { set: "base" as never })], [set()], [])).toBeNull();
});

test("the top gainer counts every copy of a version once, against the whole collection's gain", () => {
  const hp = historicPrice({ price: 20, prices1m: month(10, 20) });
  const items = [
    binderItem({ _id: "a", historicPrice: hp, quantity: 2 }),
    binderItem({ _id: "b", historicPrice: { ...hp } }),
    binderItem({ _id: "c", historicPrice: { ...historicPrice({ price: 5, prices1m: month(10, 5) }), _id: "other" } }),
  ];
  const result = topGainer([binder(items.slice(0, 2)), binder(items.slice(2))]);
  expect(result?.item._id).toBe("a");
  expect(result?.gain).toBe(30);
  expect(result?.total).toBe(25);
  expect(topGainer([binder(items.slice(2))])).toBeNull();
});
