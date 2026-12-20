import { WishlistItem } from "@/types/mongodb";
import { itemPrice } from "@/lib/items";
import { dailyPrices } from "@/lib/prices";

// The wishlist ladder: where an item's price sits against its target, today and 30 days ago, in % above the target
export const LADDER_DAYS = 30;
export const LADDER_MIN = -10;
export const LADDER_MAX = 35;
export const LADDER_TICKS = [-10, 0, 10, 20, 30];

// Position on the axis, 0 to 100: prices beyond its ends sit on them
export const ladderPosition = (distance: number) => ((Math.max(LADDER_MIN, Math.min(LADDER_MAX, distance)) - LADDER_MIN) / (LADDER_MAX - LADDER_MIN)) * 100;

export interface Rung {
  // % above the target today and 30 days ago (negative: below it)
  now: number;
  was: number;
  // At or below the target: in the buy zone
  hit: boolean;
  // Into the buy zone in the last 30 days
  crossed: boolean;
  // Above the target, and nearer to it than 30 days ago
  closer: boolean;
  // Points travelled in 30 days
  moved: number;
}

// The rung of a price against a target; null without a target or a price
export const rung = (price: number, target: number | undefined, priceThen: number): Rung | null => {
  if (target === undefined || target <= 0 || price <= 0) return null;
  const now = (price / target - 1) * 100;
  const was = priceThen > 0 ? (priceThen / target - 1) * 100 : now;
  const hit = price <= target;
  return { now, was, hit, crossed: hit && was > 0, closer: !hit && now < was, moved: Math.abs(now - was) };
};

// The month starts on the first of its 30 daily prices, as the 30-day change elsewhere
export const itemRung = (item: WishlistItem) => rung(itemPrice(item), item.target, item.historicPrice ? (dailyPrices(item.historicPrice, LADDER_DAYS)[0] ?? 0) : 0);

// For the wishlist's summary: the items in the buy zone, and the others that moved closer to their target this month (by most points first)
export const ladderSummary = (items: WishlistItem[]) => {
  const rungs = items.map((item) => ({ item, rung: itemRung(item) }));
  return {
    inZone: rungs.filter((r) => r.rung?.hit).map((r) => r.item),
    closer: rungs
      .filter((r) => r.rung?.closer)
      .sort((a, b) => b.rung!.moved - a.rung!.moved)
      .map((r) => r.item),
  };
};

// Ladder order: nearest to the target first, either side of it, then the items without a target
export const ladderOrder = (a: Rung | null, b: Rung | null) => (a ? Math.abs(a.now) : Infinity) - (b ? Math.abs(b.now) : Infinity) || 0;
