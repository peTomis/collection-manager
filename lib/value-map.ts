import { BinderItem, BinderWithItems, ItemType } from "@/types/mongodb";
import { isOwned } from "@/lib/items";
import { getPrice, priceDaysAgo } from "@/lib/prices";
import { change } from "@/lib/format";
import { Box, Placed, squarify, squarifyWithCorner } from "@/lib/treemap";

// What the binders hold, valued today and on a past day at that day's prices: the home's value map and time machine.
// The past is the current collection at past prices, so the map shows how prices moved, not what was bought since.

export interface MapTile {
  // A binder item's id, or "<binder>:rest" for the small items grouped together
  id: string;
  item?: BinderItem;
  // How many items the grouped tile stands for, and whether they are all sealed
  rest?: { count: number; sealed: boolean };
  // A whole binder in one tile: how many items it holds, and of which kind
  whole?: { count: number; kind: "cards" | "sealed" | "items" };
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

// Each binder with its items as tiles, largest first. With more than `groupFrom` items, the cheapest ones worth together up to
// `groupShare` of the binder go in one tile, laid out last; so do items under `minTileShare` of it, too small to see.
export const valueMap = (binders: BinderWithItems[], daysAgo: number, { groupFrom = 20, groupShare = 0.1, minTileShare = 0.002 } = {}): MapGroup[] =>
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
      let cut = tiles.length;
      if (tiles.length > groupFrom) {
        let grouped = 0;
        while (cut > 1 && (grouped + tiles[cut - 1].value <= value * groupShare || tiles[cut - 1].value < value * minTileShare)) grouped += tiles[--cut].value;
      }
      const kept: MapTile[] = tiles.slice(0, cut);
      const others = tiles.slice(cut);
      // A single leftover keeps its own tile
      if (others.length === 1) kept.push(others[0]);
      else if (others.length > 1) kept.push(grouped(binder._id, others));
      return { binder, value, tiles: kept };
    })
    .filter((g) => g.value > 0);

// Items, or items and a grouped tile, as one grouped tile
const grouped = (binder: string, tiles: MapTile[]): MapTile => {
  const value = tiles.reduce((s, t) => s + t.value, 0);
  const then = tiles.reduce((s, t) => s + t.then, 0);
  return {
    id: `${binder}:rest`,
    rest: {
      count: tiles.reduce((s, t) => s + (t.item ? t.item.quantity : t.rest!.count), 0),
      sealed: tiles.every((t) => (t.item ? t.item.type === ItemType.SEALED : t.rest!.sealed)),
    },
    value,
    then,
    change: change(value, then),
  };
};

// A binder's tiles laid out in its box, the grouped one in the bottom right corner. An item whose tile comes out narrower than
// `minSide` px can't be read (a dominant item leaves the others a sliver): the smallest items move to the corner until none does,
// a single one keeping its own tile there.
export const layoutTiles = (group: MapGroup, box: Box, minSide = 32): Placed<MapTile>[] => {
  let corner = group.tiles.find((t) => t.rest);
  let items = group.tiles.filter((t) => t !== corner);
  for (;;) {
    const nodes = items.map((t) => ({ value: t.value, data: t }));
    const placed = corner ? squarifyWithCorner(nodes, { value: corner.value, data: corner }, box) : squarify(nodes, box);
    const thin = Math.min(placed.filter((p) => p.data !== corner && Math.min(p.w, p.h) < minSide).length, items.length - 1);
    if (thin <= 0) return placed;
    // Items are sorted by value, largest first
    const moved = items.slice(items.length - thin);
    items = items.slice(0, items.length - thin);
    corner = !corner && moved.length === 1 ? moved[0] : grouped(group.binder._id, corner ? [...moved, corner] : moved);
  }
};

// A binder as one tile, for one too small on screen to tell its items apart
export const wholeBinder = (group: MapGroup): MapTile => {
  const items = owned(group.binder);
  const sealed = items.filter((i) => i.type === ItemType.SEALED).length;
  const then = group.tiles.reduce((s, t) => s + t.then, 0);
  return {
    id: `${group.binder._id}:whole`,
    whole: { count: items.reduce((s, i) => s + i.quantity, 0), kind: sealed === items.length ? "sealed" : sealed ? "items" : "cards" },
    value: group.value,
    then,
    change: change(group.value, then),
  };
};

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
