// What a set costs and how much of it the user has, from its catalog (lib/catalog.ts) and the user's lists.
// The database header, its set index and chase cards, and the rail's progress read these.
import { BinderWithItems, Card, CardVariantType, HistoricPrice, ItemType, Language, Sealed, WishlistWithItems } from "@/types/mongodb";
import { Catalog, priceKey } from "@/lib/catalog";
import { dailyPrices, getPrice } from "@/lib/prices";
import { isOwned } from "@/lib/items";

// Prices of every version of a product that has one
export const versionPrices = (catalog: Catalog, product: Card | Sealed): HistoricPrice[] =>
  product.variants
    .map((v) => catalog.prices.get(priceKey(product._id, v.language, "type" in v ? (v.type as CardVariantType) : undefined)))
    .filter((p): p is HistoricPrice => !!p && getPrice(p) > 0);

// The cheapest version of a product today, or in one language, or of one card variant; undefined when none has a price
export const cheapestPrice = (catalog: Catalog, product: Card | Sealed, language?: Language, type?: CardVariantType) => {
  const prices = versionPrices(catalog, product)
    .filter((p) => (!language || p.language === language) && (!type || ("type" in p && p.type === type)))
    .map(getPrice);
  return prices.length ? Math.min(...prices) : undefined;
};

// The cheapest price of each language the product is sold in, in the order of its versions
export const pricesByLanguage = (catalog: Catalog, product: Card | Sealed, type?: CardVariantType) => {
  const languages = [...new globalThis.Set(product.variants.map((v) => v.language))];
  return languages.flatMap((language) => {
    const price = cheapestPrice(catalog, product, language, type);
    return price === undefined ? [] : [{ language, price }];
  });
};

// Where the user keeps each product: binders that own it (with the quantity) and wishlists that want it, by item id
export interface Placement {
  owned: { binder: string; quantity: number }[];
  wanted: string[];
}

export const placements = (binders: BinderWithItems[], wishlists: WishlistWithItems[]) => {
  const byItem = new Map<string, Placement>();
  const get = (id: string) => byItem.get(id) ?? byItem.set(id, { owned: [], wanted: [] }).get(id)!;
  for (const binder of binders)
    for (const item of binder.items.filter(isOwned)) {
      const id = item.item?._id;
      if (!id) continue;
      const owned = get(id).owned;
      const same = owned.find((o) => o.binder === binder.name);
      if (same) same.quantity += item.quantity;
      else owned.push({ binder: binder.name, quantity: item.quantity });
    }
  for (const wishlist of wishlists)
    for (const item of wishlist.items ?? []) {
      const id = item.item?._id;
      if (id && !get(id).wanted.includes(wishlist.name)) get(id).wanted.push(wishlist.name);
    }
  return byItem;
};

// Cards of each set the user owns at least one copy of (any version), by set id
export const ownedCardsBySet = (binders: BinderWithItems[]) => {
  const bySet = new Map<string, globalThis.Set<string>>();
  for (const item of binders.flatMap((b) => b.items).filter(isOwned)) {
    if (item.type !== ItemType.CARD || !item.item?.set) continue;
    const cards = bySet.get(item.item.set) ?? bySet.set(item.item.set, new globalThis.Set()).get(item.item.set)!;
    cards.add(item.item._id);
  }
  return new Map([...bySet].map(([set, cards]) => [set, cards.size]));
};

// What buying the cheapest version of every card not owned yet costs today. Cards without a price add nothing.
export const costToComplete = (catalog: Catalog, owned: (id: string) => boolean) =>
  catalog.cards.filter((c) => !owned(c._id)).reduce((sum, c) => sum + (cheapestPrice(catalog, c) ?? 0), 0);

// The set index: what a complete set cost each day of the last `days`, buying the cheapest version of each card that day.
// Oldest first, ending today. Cards that never had a price are left out.
export const setIndex = (catalog: Catalog, days = 365) => {
  const total = Array.from({ length: days }, () => 0);
  for (const card of catalog.cards) {
    const series = versionPrices(catalog, card).map((p) => dailyPrices(p, days));
    if (!series.length) continue;
    for (let d = 0; d < days; d++) total[d] += Math.min(...series.map((s) => s[d]));
  }
  return catalog.cards.length ? total : [];
};

// The most valuable cards of the set, by their cheapest version
export const chaseCards = (catalog: Catalog, count = 5) =>
  catalog.cards
    .map((card) => ({ card, price: cheapestPrice(catalog, card) ?? 0 }))
    .filter((c) => c.price > 0)
    .sort((a, b) => b.price - a.price)
    .slice(0, count);

// Every `step` days of a daily series, always keeping today: fewer points for a chart
export const sample = (series: number[], step: number) => series.filter((_, i) => (series.length - 1 - i) % step === 0);
