import { describe, expect, test } from "vitest";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { addItemToBinder, createBinder } from "@/lib/db/binders";
import { fetchPortfolio, updatePortfolio } from "@/lib/db/portfolios";
import { getPrice } from "@/lib/prices";
import { HistoricPrice } from "@/types/mongodb";
import { idOf, newUser, seedCatalog } from "./fixtures";

describe("the portfolio", () => {
  test("adds up the owned cards and sealed products of all binders, missing slots count for nothing", async () => {
    const catalog = await seedCatalog();
    const user = newUser();
    const [a, b] = [idOf(await createBinder({ name: "A", user })), idOf(await createBinder({ name: "B", user }))];
    await addItemToBinder(user, { ...catalog.charizard, binder: a, quantity: 2 });
    await addItemToBinder(user, { ...catalog.blastoise, binder: a, quantity: 1, owned: false });
    await addItemToBinder(user, { ...catalog.box, binder: b, quantity: 1 });

    await updatePortfolio(user);
    expect(await fetchPortfolio(user)).toMatchObject({ value: 5600, cardsValue: 600, sealedValue: 5000, cardsQuantity: 2, sealedQuantity: 1, historicValue: [] });
  });

  test("prices each item as getPrice does: the last known price when today's is missing, the same version once across binders", async () => {
    const catalog = await seedCatalog();
    const user = newUser();
    const prices = (await getDb()).collection("card-historic-prices");
    // No price today (-1): the last known one of the year. No price at all: nothing.
    await prices.updateOne({ _id: new ObjectId(catalog.charizard.historicPrice) }, { $set: { price: -1, prices1y: [250, 280, -1] } });
    await prices.updateOne({ _id: new ObjectId(catalog.scyther.historicPrice) }, { $set: { price: -1, prices1y: [-1] } });
    const [a, b] = [idOf(await createBinder({ name: "A", user })), idOf(await createBinder({ name: "B", user }))];
    await addItemToBinder(user, { ...catalog.charizard, binder: a, quantity: 1 });
    await addItemToBinder(user, { ...catalog.charizard, binder: b, quantity: 2 });
    await addItemToBinder(user, { ...catalog.blastoise, binder: b, quantity: 1 });
    await addItemToBinder(user, { ...catalog.scyther, binder: b, quantity: 4 });

    await updatePortfolio(user);
    const docs = await prices.find({ _id: { $in: [catalog.charizard, catalog.blastoise, catalog.scyther].map((v) => new ObjectId(v.historicPrice)) } }).toArray();
    const expected = docs.reduce((sum, p) => sum + getPrice(p as unknown as HistoricPrice) * (String(p._id) === catalog.charizard.historicPrice ? 3 : String(p._id) === catalog.scyther.historicPrice ? 4 : 1), 0);
    expect(expected).toBe(3 * 280 + 100);
    expect(await fetchPortfolio(user)).toMatchObject({ value: expected, cardsValue: expected, sealedValue: 0, cardsQuantity: 8, sealedQuantity: 0 });
  });

  test("keeps the history the daily job wrote", async () => {
    const user = newUser();
    await (await getDb()).collection("portfolios").insertOne({ user, value: 1, historicValue: [{ timestamp: 1, value: 1 }], historicCardsValue: [], historicSealedValue: [] });
    await updatePortfolio(user);
    expect(await fetchPortfolio(user)).toMatchObject({ value: 0, historicValue: [{ timestamp: 1, value: 1 }] });
  });
});
