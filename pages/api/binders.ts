import { BinderItemToCreate, BinderToSave, ItemType } from "@/types/mongodb";
import { ObjectId } from "mongodb";
import { NextApiRequest, NextApiResponse } from "next";
import { getUserId } from "@/lib/auth";
import {
  addItemToBinder,
  changeItemQuantity,
  createBinder,
  deleteBinder,
  deleteItemFromBinder,
  deleteItemsFromBinder,
  fetchBinder,
  fetchBinders,
  fetchBindersWithCard,
  itemsFitSet,
  moveBinderItem,
  removeBinderSet,
  renameBinder,
  unlinkBinder,
} from "@/lib/db/binders";
import { setExists } from "@/lib/db/sets";
import { updatePortfolio } from "@/lib/db/portfolios";
import { LIMITS, parseObjectId, validated } from "@/lib/validation";
import { allowMethods, requireJson } from "@/lib/guards";
import * as Joi from "joi";

type Res = NextApiResponse;

const id = Joi.string().hex().length(24);
const name = Joi.string().trim().min(1).max(LIMITS.NAME_LENGTH).required();

const itemFields = {
  quantity: Joi.number().integer().min(1).max(LIMITS.QUANTITY).required(),
  name: Joi.string().max(200).required(),
  type: Joi.string().valid(ItemType.CARD, ItemType.SEALED).required(),
  historicPrice: id.required(),
  item: id.required(),
  owned: Joi.boolean().optional(),
};

const schemas = {
  binder: Joi.object<{ name: string; set?: string; wishlist?: string }>({ name, set: id.optional(), wishlist: id.optional() }),
  // Items created together with their binder, which has no id yet
  newItems: Joi.array<BinderItemToCreate[]>().items(Joi.object(itemFields)).max(LIMITS.ITEMS_PER_LIST),
  item: Joi.object<BinderToSave>({ _id: id.optional(), binder: id.required(), ...itemFields }),
  rename: Joi.object<{ id: string; name: string }>({ id: id.required(), name }),
  move: Joi.object<{ id: string; from: string; to: string; quantity: number; owned: boolean }>({
    id: id.required(),
    from: id.required(),
    to: id.required(),
    quantity: itemFields.quantity,
    owned: Joi.boolean().required(),
  }),
  itemIds: Joi.array<string[]>().items(id).min(1).max(LIMITS.ITEMS_PER_LIST),
};

// Unlink a binder and its wishlist: both stay, and stop mirroring each other. { unlink: id }
const unlink = async (user: ObjectId, body: Record<string, unknown>, res: Res) => {
  const binder = parseObjectId(body.unlink as string);
  if (!binder) return res.status(400).json({ message: "Invalid binder ID" });
  if (!(await unlinkBinder(user, binder))) return res.status(404).json({ message: "Binder not found" });
  return res.status(200).json({});
};

// Move an item to another binder: { move: { id, from, to, quantity, owned } }
const move = async (user: ObjectId, body: Record<string, unknown>, res: Res) => {
  const value = validated(schemas.move, body.move);
  if (!value) return res.status(400).json({ message: "Invalid move" });
  const moved = await moveBinderItem(user, value);
  if (moved === "not-found") return res.status(404).json({ message: "Binder item not found" });
  if (moved === "wrong-set") return res.status(422).json({ message: "Only cards of the binder's set can be added" });
  if (moved === "full") return res.status(409).json({ message: "Binder items limit reached" });
  await updatePortfolio(user);
  return res.status(200).json({});
};

// Drop a set binder's set: it then takes any card or sealed product. { removeSet: id }
const removeSet = async (user: ObjectId, body: Record<string, unknown>, res: Res) => {
  const binder = parseObjectId(body.removeSet as string);
  if (!binder) return res.status(400).json({ message: "Invalid binder ID" });
  if (!(await removeBinderSet(user, binder))) return res.status(404).json({ message: "Binder not found" });
  return res.status(200).json({});
};

// Rename: { rename: { id, name } }
const rename = async (user: ObjectId, body: Record<string, unknown>, res: Res) => {
  const value = validated(schemas.rename, body.rename);
  if (!value) return res.status(400).json({ message: "Invalid binder name" });
  if (!(await renameBinder(user, new ObjectId(value.id), value.name))) return res.status(404).json({ message: "Binder not found" });
  return res.status(200).json({});
};

// A new binder, optionally of a set, linked to a wishlist, and with its first items: { binder: { name, set?, wishlist? }, items? }
const create = async (user: ObjectId, body: Record<string, unknown>, res: Res) => {
  const binder = validated(schemas.binder, body.binder);
  if (!binder) return res.status(400).json({ message: "Invalid binder data" });
  const items = validated(schemas.newItems, body.items ?? []);
  if (!items) return res.status(400).json({ message: "Invalid binder item data" });
  const set = binder.set ? new ObjectId(binder.set) : undefined;
  if (set && !(await setExists(set))) return res.status(400).json({ message: "Set not found" });
  if (set && items.length && !(await itemsFitSet(set, items))) return res.status(422).json({ message: "Only cards of the binder's set can be added" });
  const created = await createBinder({ name: binder.name, user, ...(set && { set }), ...(binder.wishlist && { wishlist: binder.wishlist }) }, items);
  if (created === "invalid-item") return res.status(422).json({ message: "Item and price don't match" });
  if (created === "not-linkable") return res.status(409).json({ message: "Wishlist not found or already linked" });
  if (created === "full") return res.status(409).json({ message: "Binders limit reached" });
  if (items.length) await updatePortfolio(user);
  return res.status(201).json({ item: created });
};

// An item: with its _id, a new quantity (and owned) for it; without, a new item of the binder. { item }
const saveItem = async (user: ObjectId, body: Record<string, unknown>, res: Res) => {
  const item = validated(schemas.item, body.item);
  if (!item) return res.status(400).json({ message: "Invalid binder item data" });

  if (item._id) {
    if (!(await changeItemQuantity(user, item.binder, item._id, item.quantity, item.owned))) return res.status(404).json({ message: "Binder item not found" });
    await updatePortfolio(user);
    return res.status(200).json({ message: "Binder item updated successfully" });
  }

  const added = await addItemToBinder(user, item);
  if (added === "not-found") return res.status(404).json({ message: "Binder not found" });
  if (added === "invalid-item") return res.status(422).json({ message: "Item and price don't match" });
  if (added === "wrong-set") return res.status(422).json({ message: "Only cards of the binder's set can be added" });
  if (added === "full") return res.status(409).json({ message: "Binder items limit reached" });
  await updatePortfolio(user);
  return res.status(201).json({});
};

// A POST names its action by the key it sends, checked in this order
const actions = { unlink, move, removeSet, rename, binder: create, item: saveItem };

const get = async (user: ObjectId, req: NextApiRequest, res: Res) => {
  if (req.query.withcards) return res.status(200).json({ items: await fetchBindersWithCard(user) });
  if (!req.query.id) return res.status(200).json({ items: await fetchBinders(user) });
  const binder = parseObjectId(req.query.id);
  if (!binder) return res.status(400).json({ message: "Invalid binder ID" });
  return res.status(200).json({ item: await fetchBinder(binder, user) });
};

// ?id: the binder, with its item ?itemId or the items { itemIds } in the body
const remove = async (user: ObjectId, req: NextApiRequest, res: Res) => {
  const binder = parseObjectId(req.query.id);
  if (!binder) return res.status(400).json({ message: "Invalid binder ID" });

  if (req.body?.itemIds) {
    const itemIds = validated(schemas.itemIds, req.body.itemIds);
    if (!itemIds) return res.status(400).json({ message: "Invalid item IDs" });
    const deleted = await deleteItemsFromBinder(user, String(binder), itemIds);
    if (deleted) await updatePortfolio(user);
    return res.status(200).json({ deleted });
  }

  if (req.query.itemId) {
    const item = parseObjectId(req.query.itemId);
    if (!item) return res.status(400).json({ message: "Invalid item ID" });
    if (!(await deleteItemFromBinder(user, String(binder), String(item)))) return res.status(404).json({ message: "Binder item not found" });
    await updatePortfolio(user);
    return res.status(200).json({ message: "Binder item deleted successfully" });
  }

  if (!(await deleteBinder(String(binder), user))) return res.status(404).json({ message: "Binder not found" });
  await updatePortfolio(user);
  return res.status(200).json({ message: "Binder deleted successfully" });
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
