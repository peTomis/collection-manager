import { describe, expect, test } from "vitest";
import { dailyPrices, getPastPrice, getPrice, priceDaysAgo } from "@/lib/prices";
import { historicPrice } from "./factories";

describe("getPrice", () => {
  test("is the current price when there is one", () => {
    expect(getPrice(historicPrice({ price: 12, prices1y: [5, 8] }))).toBe(12);
  });

  test("falls back to the latest known day of the year when today is missing (-1)", () => {
    expect(getPrice(historicPrice({ price: -1, prices1y: [5, 8, -1, -1] }))).toBe(8);
  });

  test("is 0 without any price", () => {
    expect(getPrice(historicPrice({ price: 0 }))).toBe(0);
    expect(getPrice(historicPrice({ price: -1, prices1y: [-1, -1] }))).toBe(0);
  });
});

describe("getPastPrice", () => {
  test("is the oldest known price in the period, skipping missing days", () => {
    const hp = historicPrice({ price: 20, prices1w: [-1, 10, 15], prices1m: [7, 10] });
    expect(getPastPrice(hp, "1w")).toBe(10);
    expect(getPastPrice(hp, "1m")).toBe(7);
  });

  test("is the current price when the period has no history, so the change is 0", () => {
    expect(getPastPrice(historicPrice({ price: 20, prices1d: [-1] }), "1d")).toBe(20);
    expect(getPastPrice(historicPrice({ price: 20 }), "1y")).toBe(20);
  });
});

describe("dailyPrices", () => {
  test("ends on the current price and keeps the history's days before it", () => {
    expect(dailyPrices(historicPrice({ price: 12, prices1m: [8, 9, 10, 11] }), 4)).toEqual([8, 9, 10, 12]);
  });

  test("fills missing days from the day before, and the days before the history from its first day", () => {
    expect(dailyPrices(historicPrice({ price: 12, prices1m: [-1, 9, -1, 0, 11] }), 7)).toEqual([9, 9, 9, 9, 9, 9, 12]);
  });

  test("reads the year for more than 30 days", () => {
    expect(dailyPrices(historicPrice({ price: 5, prices1m: [1, 1], prices1y: [3, 4, 4] }), 31)).toHaveLength(31);
    expect(dailyPrices(historicPrice({ price: 5, prices1m: [1, 1], prices1y: [3, 4, 4] }), 31).slice(-3)).toEqual([3, 4, 5]);
  });

  test("is empty without a price", () => {
    expect(dailyPrices(historicPrice({ price: 0 }), 7)).toEqual([]);
  });
});

describe("priceDaysAgo", () => {
  test("is today's price for 0 days, the history's day otherwise", () => {
    const hp = historicPrice({ price: 12, prices1m: [8, 9, 10, 11] });
    expect(priceDaysAgo(hp, 0)).toBe(12);
    expect(priceDaysAgo(hp, 1)).toBe(10);
    expect(priceDaysAgo(hp, 3)).toBe(8);
    expect(priceDaysAgo(hp, 10)).toBe(8);
  });
});
