import { describe, expect, test } from "vitest";
import { chaseCards, cheapestPrice, costToComplete, ownedCardsBySet, placements, pricesByLanguage, sample, setIndex } from "@/lib/set-stats";
import { Catalog, priceKey } from "@/lib/catalog";
import { Card, CardVariantType, HistoricPrice, ItemType, Language } from "@/types/mongodb";
import { binder, binderItem, card, historicPrice, wishlist, wishlistItem } from "./factories";

const EN = Language.ENGLISH;
const IT = Language.ITALIAN;
const REG = CardVariantType.REGULAR;
const FIRST = CardVariantType.FIRST_EDITION;

// A catalog of cards, each with its versions' prices: [language, type, price, prices1y?]
const catalogOf = (cards: [Card, [Language, CardVariantType, number, number[]?][]][]): Catalog => {
  const prices = new Map<string, HistoricPrice>();
  for (const [c, versions] of cards)
    for (const [language, type, price, prices1y] of versions) prices.set(priceKey(c._id, language, type), { ...historicPrice({ price, prices1y, prices1m: prices1y?.slice(-30) }), language, type } as HistoricPrice);
  return { cards: cards.map(([c, versions]) => ({ ...c, variants: versions.map(([language, type]) => ({ language, type, url: "" })) })), sealed: [], prices };
};

const charizard = card({ _id: "c4", name: "Charizard", number: 4 });
const pikachu = card({ _id: "c58", name: "Pikachu", number: 58 });
const switchCard = card({ _id: "c95", name: "Switch", number: 95 });

const catalog = catalogOf([
  [charizard, [[EN, REG, 400], [IT, REG, 300], [EN, FIRST, 2000]]],
  [pikachu, [[EN, REG, 2], [IT, REG, 3]]],
  [switchCard, [[EN, REG, 0]]],
]);

describe("cheapestPrice", () => {
  test("is the cheapest version with a price, or of one language", () => {
    expect(cheapestPrice(catalog, catalog.cards[0])).toBe(300);
    expect(cheapestPrice(catalog, catalog.cards[0], EN)).toBe(400);
    expect(cheapestPrice(catalog, catalog.cards[2])).toBeUndefined();
  });
});

describe("pricesByLanguage", () => {
  test("lists each language once with its cheapest version", () => {
    expect(pricesByLanguage(catalog, catalog.cards[0])).toEqual([
      { language: EN, price: 400 },
      { language: IT, price: 300 },
    ]);
  });

  test("with a variant, prices only that variant and leaves out languages without it", () => {
    expect(pricesByLanguage(catalog, catalog.cards[0], FIRST)).toEqual([{ language: EN, price: 2000 }]);
    expect(pricesByLanguage(catalog, catalog.cards[1], FIRST)).toEqual([]);
    expect(cheapestPrice(catalog, catalog.cards[0], undefined, FIRST)).toBe(2000);
  });
});

describe("costToComplete", () => {
  test("adds the cheapest version of every card not owned, unpriced cards add nothing", () => {
    expect(costToComplete(catalog, () => false)).toBe(302);
    expect(costToComplete(catalog, (id) => id === "c4")).toBe(2);
  });
});

describe("setIndex", () => {
  test("is the cheapest complete set of each day, ending today", () => {
    const daily = catalogOf([
      [charizard, [[EN, REG, 12, [10, 11, 12]], [IT, REG, 13, [9, 14, 13]]]],
      [pikachu, [[EN, REG, 2, [1, 2, 2]]]],
    ]);
    expect(setIndex(daily, 3)).toEqual([10, 13, 14]);
  });
});

describe("chaseCards", () => {
  test("are the most valuable cards by their cheapest version", () => {
    expect(chaseCards(catalog, 5).map((c) => [c.card.name, c.price])).toEqual([
      ["Charizard", 300],
      ["Pikachu", 2],
    ]);
  });
});

describe("placements and ownedCardsBySet", () => {
  const binders = [
    binder([binderItem({ _id: "a", item: charizard, quantity: 2 }), binderItem({ _id: "b", item: pikachu, owned: false })], { name: "Vintage" }),
    binder([binderItem({ _id: "c", item: charizard, quantity: 1 })], { _id: "b2", name: "Vault" }),
  ];
  const wishlists = [wishlist([{ ...wishlistItem(2), item: pikachu }])];

  test("tell where each item is owned and wanted, missing slots aside", () => {
    const byItem = placements(binders, wishlists);
    expect(byItem.get("c4")).toEqual({ owned: [{ binder: "Vintage", quantity: 2 }, { binder: "Vault", quantity: 1 }], wanted: [] });
    expect(byItem.get("c58")).toEqual({ owned: [], wanted: ["Wishlist"] });
  });

  test("count each owned card of a set once", () => {
    expect(ownedCardsBySet(binders)).toEqual(new Map([["base", 1]]));
    expect(ownedCardsBySet([binder([binderItem({ type: ItemType.SEALED })])]).size).toBe(0);
  });
});

describe("sample", () => {
  test("keeps every nth day counting back from today", () => {
    expect(sample([1, 2, 3, 4, 5, 6, 7], 3)).toEqual([1, 4, 7]);
  });
});
