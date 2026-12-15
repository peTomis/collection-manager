// Server only: a user's wishlists and their items in the database
import { ObjectId } from "mongodb";
import { ItemType, Wishlist, WishlistItem, WishlistItemToCreate, WishlistToSave } from "@/types/mongodb";
import { getDb, inTransaction } from "@/lib/mongodb";
import { deleteLinked, linkable, mirrorToBinder, mirrorToWishlist, setLink, unmirrorFromBinder } from "@/lib/mirror";
import { mergeMovedItem } from "@/lib/items";
import { LIMITS } from "@/lib/limits";
import { insertCapped } from "@/lib/caps";
import { fetchListsWithItems, pricesMatchItems } from "./lists";
import { updatePortfolio } from "./portfolios";

export const fetchWishlists = async (user: ObjectId): Promise<Wishlist[]> => {
  const db = await getDb();
  const items = await db.collection("wishlists").find({ user }).toArray();
  return items as unknown as Wishlist[];
};

export const fetchWishlistsWithCard = async (user: ObjectId): Promise<Wishlist[]> => fetchListsWithItems<Wishlist & { items: WishlistItem[] }>(await getDb(), "wishlist", user);

export const fetchWishlist = async (_id: ObjectId, user: ObjectId): Promise<Wishlist> => {
  const db = await getDb();
  const item = await db.collection("wishlists").findOne({ _id, user });
  return JSON.parse(JSON.stringify(item));
};

// items: the wishlist's first items, e.g. a whole set added at once.
// A linked binder keeps its missing items in step with the wishlist (the caller sends matching items): it must exist and be free.
export const createWishlist = async (wishlist: Omit<Wishlist, "_id">, items: WishlistItemToCreate[] = []): Promise<Wishlist | "invalid-item" | "not-linkable" | "full"> => {
  const db = await getDb();
  if (!(await pricesMatchItems(db, items))) return "invalid-item";
  if (!(await linkable(db, wishlist.user, "binders", wishlist.binder))) return "not-linkable";
  const insertedId = await insertCapped(db, "wishlists", wishlist, { user: wishlist.user }, LIMITS.LISTS_PER_USER);
  if (!insertedId) return "full";
  const id = String(insertedId);
  if (items.length) {
    // Only the known fields are stored, stamped with the owner
    await db.collection("wishlist-items").insertMany(
      items.map((i) => ({
        name: i.name,
        type: i.type,
        item: i.item,
        historicPrice: i.historicPrice,
        wishlist: id,
        user: wishlist.user,
        ...(i.target !== undefined && { target: i.target }),
      }))
    );
  }
  await setLink(db, wishlist.user, "binders", wishlist.binder, id);
  return JSON.parse(JSON.stringify({ ...wishlist, _id: insertedId }));
};

export const renameWishlist = async (user: ObjectId, _id: ObjectId, name: string): Promise<boolean> => {
  const db = await getDb();
  const result = await db.collection("wishlists").updateOne({ _id, user }, { $set: { name } });
  return result.matchedCount === 1;
};

export const deleteWishlist = async (id: string, user: ObjectId): Promise<boolean> => {
  const db = await getDb();
  const _id = new ObjectId(id);
  const deleted = await db.collection("wishlists").findOneAndDelete({ _id, user });
  if (!deleted) return false;
  await db.collection("wishlist-items").deleteMany({ wishlist: id, user });
  // The linked binder goes too, and what it owned leaves the portfolio
  if (await deleteLinked(db, user, "binders", deleted.binder)) await updatePortfolio(user);
  return true;
};

export const addItemToWishlist = async (user: ObjectId, item: WishlistToSave): Promise<WishlistItem | "not-found" | "invalid-item" | "full"> => {
  const db = await getDb();
  if (!(await pricesMatchItems(db, [item]))) return "invalid-item";
  const wishlistData = await db.collection("wishlists").findOne({ _id: new ObjectId(item.wishlist), user });
  if (!wishlistData) return "not-found";
  // Only the known fields are stored, stamped with the owner
  const itemData = {
    name: item.name,
    type: item.type,
    item: item.item,
    historicPrice: item.historicPrice,
    wishlist: item.wishlist,
    user,
    ...(item.target !== undefined && { target: item.target }),
  };
  const insertedId = await insertCapped(db, "wishlist-items", itemData, { wishlist: item.wishlist, user }, LIMITS.ITEMS_PER_LIST);
  if (!insertedId) return "full";
  await mirrorToBinder(db, user, wishlistData.binder, item);
  return JSON.parse(JSON.stringify({ ...itemData, _id: insertedId }));
};

export const setItemTarget = async (user: ObjectId, wishlist: string, id: string, target?: number): Promise<boolean> => {
  const db = await getDb();
  const _id = new ObjectId(id);
  const wishlistData = await db.collection("wishlists").findOne({ _id: new ObjectId(wishlist), user });
  if (!wishlistData) return false;
  const update = target === undefined ? { $unset: { target: "" } } : { $set: { target } };
  const result = await db.collection("wishlist-items").updateOne({ _id, wishlist, user }, update);
  return result.matchedCount === 1;
};

export const deleteItemFromWishlist = async (user: ObjectId, wishlist: string, id: string): Promise<boolean> => {
  const db = await getDb();
  const _id = new ObjectId(id);
  const wishlistData = await db.collection("wishlists").findOne({ _id: new ObjectId(wishlist), user });
  if (!wishlistData) return false;
  const deleted = await db.collection("wishlist-items").findOneAndDelete({ _id, wishlist, user });
  if (!deleted) return false;
  await unmirrorFromBinder(db, user, wishlistData.binder, deleted.historicPrice);
  return true;
};

// Bought: one owned copy into the binder (filling its missing slot, or one more copy), and off the wishlist, as one transaction:
// the item never leaves the wishlist without reaching the binder. Same merge as moving between binders (mergeMovedItem).
export const acquireWishlistItem = async (user: ObjectId, acquire: { id: string; wishlist: string; binder: string }): Promise<"acquired" | "not-found" | "wrong-set" | "full"> =>
  inTransaction(async (db, session) => {
    // One at a time: operations of a transaction can't run in parallel (the driver would start it more than once)
    const wishlist = await db.collection("wishlists").findOne({ _id: new ObjectId(acquire.wishlist), user }, { session });
    const binder = await db.collection("binders").findOne({ _id: new ObjectId(acquire.binder), user }, { session });
    const item = await db.collection("wishlist-items").findOne({ _id: new ObjectId(acquire.id), wishlist: acquire.wishlist, user }, { session });
    if (!wishlist || !binder || !item) return "not-found";
    const existing = await db.collection("binder-items").findOne({ binder: acquire.binder, user, historicPrice: item.historicPrice }, { session });

    if (existing) {
      const { quantity } = mergeMovedItem({ quantity: 1, owned: true }, { quantity: existing.quantity, owned: existing.owned });
      await db.collection("binder-items").updateOne({ _id: existing._id }, { $set: { quantity }, $unset: { owned: "" } }, { session });
    } else {
      // A set binder only takes cards of its set
      if (binder.set) {
        const card = item.type === ItemType.CARD ? await db.collection("cards").findOne({ _id: new ObjectId(item.item) }, { session }) : null;
        if (card?.set !== String(binder.set)) return "wrong-set";
      }
      const itemData = { name: item.name, type: item.type, item: item.item, historicPrice: item.historicPrice, quantity: 1, binder: acquire.binder, user };
      if (!(await insertCapped(db, "binder-items", itemData, { binder: acquire.binder, user }, LIMITS.ITEMS_PER_LIST, session))) {
        await session.abortTransaction();
        return "full";
      }
    }
    // Owned now: the binder's linked wishlist no longer wants it (when that's this wishlist, this takes the item off it)
    await mirrorToWishlist(db, user, binder.wishlist, item as unknown as WishlistToSave, false, session);
    if (binder.wishlist !== acquire.wishlist) {
      await db.collection("wishlist-items").deleteOne({ _id: item._id }, { session });
      // This wishlist's own linked binder stops tracking it as missing (owned copies stay)
      await unmirrorFromBinder(db, user, wishlist.binder, item.historicPrice, session);
    }
    return "acquired";
  });
