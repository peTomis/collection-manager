// Server only: recomputes a user's portfolio totals from their binders
import { Db, ObjectId } from "mongodb";
import { ItemType } from "@/types/mongodb";

const round = (value: number) => Number(value.toFixed(2));

// The price getPrice reads (lib/prices.ts), worked out by MongoDB: the price, or when it is -1 the last known one of the year.
// A price document carries its whole history, which the totals don't need: only this number crosses the network.
const currentPrice = {
  $cond: [
    { $ne: ["$price", -1] },
    { $ifNull: ["$price", 0] },
    { $ifNull: [{ $arrayElemAt: [{ $filter: { input: { $ifNull: ["$prices1y", []] }, cond: { $ne: ["$$this", -1] } } }, -1] }, 0] },
  ],
};

// Current value and quantities of the user's cards and sealed products, after any binder change.
// Same totals as the scraper's daily makeAverage, which also appends the day's point to the histories:
// here the histories are left alone (the home chart ends on the current value anyway), and created empty for new users.
// Every change recomputes all of it, so the totals always follow the latest prices: no running sum to drift.
export const refreshPortfolio = async (db: Db, user: ObjectId) => {
  // The quantity of each price, across binders. Missing slots are not owned: they add nothing
  const held = await db
    .collection("binder-items")
    .aggregate<{ _id: { historicPrice: string; card: boolean }; quantity: number }>([
      { $match: { user, owned: { $ne: false } } },
      { $group: { _id: { historicPrice: "$historicPrice", card: { $eq: ["$type", ItemType.CARD] } }, quantity: { $sum: "$quantity" } } },
    ])
    .toArray();

  // One query per price collection, for each price once
  const priceIds = (card: boolean) => held.filter((h) => h._id.card === card).map((h) => new ObjectId(h._id.historicPrice));
  const [cardPrices, sealedPrices] = await Promise.all(
    (["card-historic-prices", "sealed-historic-prices"] as const).map((name, i) =>
      db
        .collection(name)
        .find({ _id: { $in: priceIds(i === 0) } }, { projection: { price: currentPrice } })
        .toArray()
    )
  );
  const prices = new Map([...cardPrices, ...sealedPrices].map((p) => [String(p._id), Number(p.price) || 0]));

  let cardsValue = 0;
  let sealedValue = 0;
  let cardsQuantity = 0;
  let sealedQuantity = 0;
  for (const { _id, quantity } of held) {
    const value = (prices.get(_id.historicPrice) ?? 0) * quantity;
    if (_id.card) {
      cardsValue += value;
      cardsQuantity += quantity;
    } else {
      sealedValue += value;
      sealedQuantity += quantity;
    }
  }

  await db.collection("portfolios").updateOne(
    { user },
    {
      $set: { value: round(cardsValue + sealedValue), cardsValue: round(cardsValue), sealedValue: round(sealedValue), cardsQuantity, sealedQuantity },
      $setOnInsert: { historicValue: [], historicCardsValue: [], historicSealedValue: [] },
    },
    { upsert: true }
  );
};
