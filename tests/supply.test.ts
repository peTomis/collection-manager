import { describe, expect, test } from "vitest";
import { supplyTrend } from "@/lib/supply";

const DAY = 24 * 60 * 60 * 1000;
// One record a day, the last one today
const daily = (...items: number[]) => items.map((n, i) => ({ items: n, timestamp: (i - items.length + 1) * DAY + 100 * DAY }));

describe("supplyTrend", () => {
  test("is null without records", () => {
    expect(supplyTrend([])).toBeNull();
  });

  test("compares today with the first day of the last 30", () => {
    const records = daily(99, ...Array.from({ length: 29 }, () => 31), 14);
    const supply = supplyTrend(records)!;
    expect(supply.days).toHaveLength(30);
    expect([supply.from, supply.to]).toEqual([31, 14]);
    expect(supply.state).toBe("thinning");
  });

  test("grows from 30% more, and is steady below that", () => {
    expect(supplyTrend(daily(10, 13))!.state).toBe("growing");
    expect(supplyTrend(daily(10, 12))!.state).toBe("steady");
    expect(supplyTrend(daily(10, 7))!.state).toBe("thinning");
  });

  test("is steady with a single day, or with nothing listed at the start", () => {
    expect(supplyTrend(daily(10))!.state).toBe("steady");
    expect(supplyTrend(daily(0, 5))).toMatchObject({ change: 0, state: "steady" });
  });
});
