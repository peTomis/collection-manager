import { BinderItem, BinderWithItems, Set, WishlistWithItems } from "@/types/mongodb";
import { binderSetId, isOwned, setCompletion, targetHit } from "@/lib/items";
import { itemRung } from "@/lib/ladder";
import { getPastPrice, getPrice } from "@/lib/prices";

// The home's "Worth a look": what changed in the collection that deserves a visit, from the wishlists, the binders and the prices

// Wishlist items at or below their target, those that got there this month first
export const grailsAtTarget = (wishlists: WishlistWithItems[]) => {
  const items = wishlists.flatMap((w) => w.items ?? []).filter(targetHit);
  const crossed = items.filter((i) => itemRung(i)?.crossed);
  return { items: [...crossed, ...items.filter((i) => !crossed.includes(i))], crossed: crossed.length };
};

// The set binder nearest to complete (started, and not complete yet), with its linked wishlist if it has one
export const nearestSet = (binders: BinderWithItems[], sets: Set[], wishlists: WishlistWithItems[]) => {
  const candidates = binders
    .filter((b) => binderSetId(b))
    .map((binder) => ({ binder, completion: setCompletion(binder, sets) }))
    .filter((c): c is { binder: BinderWithItems; completion: NonNullable<ReturnType<typeof setCompletion>> } => !!c.completion && c.completion.owned > 0 && c.completion.owned < c.completion.total)
    .sort((a, b) => b.completion.owned / b.completion.total - a.completion.owned / a.completion.total);
  const best = candidates[0];
  if (!best) return null;
  return { ...best, missing: best.completion.total - best.completion.owned, wishlist: wishlists.find((w) => w._id === best.binder.wishlist) };
};

// The item that gained most in 30 days (the same version across binders counts once, with all its copies), and the whole collection's gain
export const topGainer = (binders: BinderWithItems[]) => {
  const byVersion = new Map<string, { item: BinderItem; gain: number }>();
  let total = 0;
  for (const item of binders.flatMap((b) => b.items)) {
    if (!isOwned(item) || !item.historicPrice) continue;
    const now = getPrice(item.historicPrice);
    if (!now) continue;
    const gain = (now - getPastPrice(item.historicPrice, "1m")) * item.quantity;
    total += gain;
    const entry = byVersion.get(item.historicPrice._id);
    byVersion.set(item.historicPrice._id, { item: entry?.item ?? item, gain: (entry?.gain ?? 0) + gain });
  }
  const best = Array.from(byVersion.values()).sort((a, b) => b.gain - a.gain)[0];
  return best && best.gain > 0 ? { ...best, total } : null;
};

