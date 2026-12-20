import { WishlistItemToCreate, WishlistToSave, ItemType } from "@/types/mongodb";
import { ObjectId } from "mongodb";
import { NextApiRequest, NextApiResponse } from "next";
import { getUserId } from "@/lib/auth";
import {
  acquireWishlistItem,
  addItemToWishlist,
  createWishlist,
  deleteItemFromWishlist,
  deleteWishlist,
  fetchWishlist,
  fetchWishlists,
  fetchWishlistsWithCard,
  renameWishlist,
  setItemTarget,
} from "@/lib/db/wishlists";
import { updatePortfolio } from "@/lib/db/portfolios";
import { LIMITS, parseObjectId, validated } from "@/lib/validation";
import { allowMethods, requireJson } from "@/lib/guards";
import * as Joi from "joi";

type Res = NextApiResponse;

const id = Joi.string().hex().length(24);
const name = Joi.string().trim().min(1).max(LIMITS.NAME_LENGTH).required();

const itemFields = {
  name: Joi.string().max(200).required(),
  type: Joi.string().valid(ItemType.CARD, ItemType.SEALED).required(),
  historicPrice: id.required(),
  item: id.required(),
  target: Joi.number().min(0).max(10_000_000).optional(),
};

const schemas = {
  wishlist: Joi.object<{ name: string; binder?: string }>({ name, binder: id.optional() }),
  // Items created together with their wishlist, which has no id yet
  newItems: Joi.array<WishlistItemToCreate[]>().items(Joi.object(itemFields)).max(LIMITS.ITEMS_PER_LIST),
  item: Joi.object<WishlistToSave>({ _id: id.optional(), wishlist: id.required(), ...itemFields }),
  rename: Joi.object<{ id: string; name: string }>({ id: id.required(), name }),
  acquire: Joi.object<{ id: string; wishlist: string; binder: string }>({ id: id.required(), wishlist: id.required(), binder: id.required() }),
};

// Bought: into a binder and off the wishlist, { acquire: { id, wishlist, binder } }
const acquire = async (user: ObjectId, body: Record<string, unknown>, res: Res) => {
  const value = validated(schemas.acquire, body.acquire);
  if (!value) return res.status(400).json({ message: "Invalid item" });
  const acquired = await acquireWishlistItem(user, value);
  if (acquired === "not-found") return res.status(404).json({ message: "Wishlist item or binder not found" });
  if (acquired === "wrong-set") return res.status(422).json({ message: "Only cards of the binder's set can be added" });
  if (acquired === "full") return res.status(409).json({ message: "Binder items limit reached" });
  await updatePortfolio(user);
  return res.status(200).json({});
};

// Rename: { rename: { id, name } }
const rename = async (user: ObjectId, body: Record<string, unknown>, res: Res) => {
  const value = validated(schemas.rename, body.rename);
  if (!value) return res.status(400).json({ message: "Invalid wishlist name" });
  if (!(await renameWishlist(user, new ObjectId(value.id), value.name))) return res.status(404).json({ message: "Wishlist not found" });
  return res.status(200).json({});
};

// A new wishlist, optionally linked to a binder, with its first items: { wishlist: { name, binder? }, items? }
const create = async (user: ObjectId, body: Record<string, unknown>, res: Res) => {
  const wishlist = validated(schemas.wishlist, body.wishlist);
  if (!wishlist) return res.status(400).json({ message: "Invalid wishlist data" });
  const items = validated(schemas.newItems, body.items ?? []);
  if (!items) return res.status(400).json({ message: "Invalid wishlist item data" });
  const created = await createWishlist({ name: wishlist.name, user, ...(wishlist.binder && { binder: wishlist.binder }) }, items);
  if (created === "invalid-item") return res.status(422).json({ message: "Item and price don't match" });
  if (created === "not-linkable") return res.status(409).json({ message: "Binder not found or already linked" });
  if (created === "full") return res.status(409).json({ message: "Wishlists limit reached" });
  return res.status(201).json({ item: created });
};

// An item: with its _id, a new target for it; without, a new item of the wishlist. { item }
const saveItem = async (user: ObjectId, body: Record<string, unknown>, res: Res) => {
  const item = validated(schemas.item, body.item);
  if (!item) return res.status(400).json({ message: "Invalid wishlist item data" });

  if (item._id) {
    if (!(await setItemTarget(user, item.wishlist, item._id, item.target))) return res.status(404).json({ message: "Wishlist item not found" });
    return res.status(200).json({ message: "Wishlist item updated successfully" });
  }

  const added = await addItemToWishlist(user, item);
  if (added === "not-found") return res.status(404).json({ message: "Wishlist not found" });
  if (added === "invalid-item") return res.status(422).json({ message: "Item and price don't match" });
  if (added === "full") return res.status(409).json({ message: "Wishlist items limit reached" });
  return res.status(201).json({});
};

// A POST names its action by the key it sends, checked in this order
const actions = { acquire, rename, wishlist: create, item: saveItem };

const get = async (user: ObjectId, req: NextApiRequest, res: Res) => {
  if (req.query.withcards) return res.status(200).json({ items: await fetchWishlistsWithCard(user) });
  if (!req.query.id) return res.status(200).json({ items: await fetchWishlists(user) });
  const wishlist = parseObjectId(req.query.id);
  if (!wishlist) return res.status(400).json({ message: "Invalid wishlist ID" });
  return res.status(200).json({ item: await fetchWishlist(wishlist, user) });
};

// ?id: the wishlist, or its item ?itemId
const remove = async (user: ObjectId, req: NextApiRequest, res: Res) => {
  const wishlist = parseObjectId(req.query.id);
  if (!wishlist) return res.status(400).json({ message: "Invalid wishlist ID" });

  if (req.query.itemId) {
    const item = parseObjectId(req.query.itemId);
    if (!item) return res.status(400).json({ message: "Invalid item ID" });
    if (!(await deleteItemFromWishlist(user, String(wishlist), String(item)))) return res.status(404).json({ message: "Wishlist item not found" });
    return res.status(200).json({ message: "Wishlist item deleted successfully" });
  }

  if (!(await deleteWishlist(String(wishlist), user))) return res.status(404).json({ message: "Wishlist not found" });
  return res.status(200).json({ message: "Wishlist deleted successfully" });
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (!allowMethods(req, res, ["GET", "POST", "DELETE"])) return;
  const user = await getUserId(req, res);
  if (!user) return res.status(401).json({ message: "Sign in to use your collection" });

  if (req.method === "GET") return get(user, req, res);
  if (req.method === "DELETE") return remove(user, req, res);

  if (!requireJson(req, res)) return;
  const body = (req.body ?? {}) as Record<string, unknown>;
  const action = (Object.keys(actions) as (keyof typeof actions)[]).find((key) => body[key]);
  if (!action) return res.status(400).json({ message: "Invalid request" });
  return actions[action](user, body, res);
}
