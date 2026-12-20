import { BinderItem, BinderWithItems, ItemType } from "@/types/mongodb";
import { isOwned } from "@/lib/items";
import { getPrice, priceDaysAgo } from "@/lib/prices";
import { change } from "@/lib/format";

// What the binders hold, valued today and on a past day at that day's prices: the home's value map and time machine.
// The past is the current collection at past prices, so the map shows how prices moved, not what was bought since.

export interface MapTile {
  // A binder item's id, or "<binder>:rest" for the small items grouped together
  id: string;
  item?: BinderItem;
  // How many items the grouped tile stands for, and whether they are all sealed
  rest?: { count: number; sealed: boolean };
  value: number;
  then: number;
  change: number;
}

export interface MapGroup {
  binder: BinderWithItems;
  value: number;
  tiles: MapTile[];
}

const owned = (binder: BinderWithItems) => binder.items.filter((i) => isOwned(i) && i.historicPrice && getPrice(i.historicPrice) > 0);

// Each binder with its largest items as tiles (at most `maxTiles`, each at least `minShare` of the binder) and the rest in one tile
export const valueMap = (binders: BinderWithItems[], daysAgo: number, { maxTiles = 5, minShare = 0.04 } = {}): MapGroup[] =>
  binders
    .map((binder) => {
      const tiles = owned(binder)
        .map((item) => {
          const value = getPrice(item.historicPrice) * item.quantity;
          const then = priceDaysAgo(item.historicPrice, daysAgo) * item.quantity;
          return { id: item._id, item, value, then, change: change(value, then) };
        })
        .sort((a, b) => b.value - a.value);
      const value = tiles.reduce((s, t) => s + t.value, 0);
      const kept = tiles.filter((t, i) => i < maxTiles && t.value >= value * minShare);
      const others = tiles.slice(kept.length);
      const shown: MapTile[] = kept;
      // A single leftover keeps its own tile
      if (others.length === 1) shown.push(others[0]);
      else if (others.length > 1) {
        const restValue = others.reduce((s, t) => s + t.value, 0);
        const restThen = others.reduce((s, t) => s + t.then, 0);
        shown.push({
          id: `${binder._id}:rest`,
          rest: { count: others.reduce((s, t) => s + t.item.quantity, 0), sealed: others.every((t) => t.item.type === ItemType.SEALED) },
          value: restValue,
          then: restThen,
          change: change(restValue, restThen),
        });
      }
      return { binder, value, tiles: shown };
    })
    .filter((g) => g.value > 0);

// The collection's value on a past day at that day's prices, split into cards and sealed
export const collectionAt = (binders: BinderWithItems[], daysAgo: number) => {
  let cards = 0;
  let sealed = 0;
  for (const item of binders.flatMap(owned)) {
    const value = (daysAgo ? priceDaysAgo(item.historicPrice, daysAgo) : getPrice(item.historicPrice)) * item.quantity;
    if (item.type === ItemType.SEALED) sealed += value;
    else cards += value;
  }
  return { cards, sealed };
};

// The item that weighs most in the collection, as a share of its value
export const largestShare = (groups: MapGroup[]) => {
  const total = groups.reduce((s, g) => s + g.value, 0);
  const largest = groups
    .flatMap((g) => g.tiles)
    .filter((t) => t.item)
    .sort((a, b) => b.value - a.value)[0];
  return largest && total ? { item: largest.item!, share: largest.value / total } : null;
};
