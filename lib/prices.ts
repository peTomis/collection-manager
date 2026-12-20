import { HistoricPrice } from "@/types/mongodb";

// Current price of an item version: today's, or the latest known day when today is missing (-1)
export const getPrice = (historicPrice: HistoricPrice) => {
  if (!historicPrice || !historicPrice.price) return 0;
  if (historicPrice.price !== -1) return historicPrice.price;
  const lastPrice = historicPrice.prices1y
    .slice()
    .reverse()
    .find((price) => price !== -1);
  return lastPrice ?? 0;
};

export type PricePeriod = "1d" | "1w" | "1m" | "1y";

// Oldest known price in the period's history (arrays run oldest first, -1 marks a missing day)
export const getPastPrice = (historicPrice: HistoricPrice, period: PricePeriod) => {
  const prices = historicPrice?.[`prices${period}`] ?? [];
  return prices.find((price) => price > 0) ?? getPrice(historicPrice);
};

// Daily prices of the last `days` days, oldest first and ending today: the history aligned on its last day, with missing days (-1 or 0)
// filled from the day before, and the days before the first known one from it. Today is the current price. Empty without any price.
export const dailyPrices = (historicPrice: HistoricPrice, days: number): number[] => {
  const now = getPrice(historicPrice);
  if (!now || days < 1) return [];
  const history = (days <= 30 ? historicPrice.prices1m : historicPrice.prices1y) ?? [];
  // The last entry of the history is today: the current price replaces it
  const before = history.slice(0, -1);
  const past = before.slice(Math.max(0, before.length - (days - 1)));
  const series = Array.from({ length: days - 1 - past.length }, () => -1).concat(past, [now]);
  const first = series.find((p) => p > 0)!;
  let last = first;
  return series.map((p) => (last = p > 0 ? p : last));
};

// The price `daysAgo` days before today (0: today), from the daily history
export const priceDaysAgo = (historicPrice: HistoricPrice, daysAgo: number) => {
  const series = dailyPrices(historicPrice, daysAgo + 1);
  return series[0] ?? 0;
};
