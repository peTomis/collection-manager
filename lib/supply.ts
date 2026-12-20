// How the number of listings of a version moved over the last month: fewer copies for sale ("thinning") or more ("growing").
// Read from the daily price records, each of which counts the listings available that day (`items`).

export const SUPPLY_DAYS = 30;
// A change of at least this much over the window is a signal; less is steady
export const SUPPLY_THRESHOLD = 0.3;

const DAY = 24 * 60 * 60 * 1000;

export type SupplyState = "thinning" | "growing" | "steady";

export interface Supply {
  // The records of the window, oldest first
  days: { items: number; timestamp: number }[];
  // Listings at the start of the window and today
  from: number;
  to: number;
  // to / from − 1, 0 when there were none at the start
  change: number;
  state: SupplyState;
}

// The last SUPPLY_DAYS days of records, ending on the latest one; null without any
export const supplyTrend = (records: { items: number; timestamp: number }[]): Supply | null => {
  if (!records.length) return null;
  const last = records[records.length - 1];
  const days = records.filter((r) => r.timestamp > last.timestamp - SUPPLY_DAYS * DAY);
  const from = days[0].items;
  const to = last.items;
  const change = from > 0 ? to / from - 1 : 0;
  const state: SupplyState = days.length < 2 || from === 0 ? "steady" : change <= -SUPPLY_THRESHOLD ? "thinning" : change >= SUPPLY_THRESHOLD ? "growing" : "steady";
  return { days, from, to, change, state };
};
