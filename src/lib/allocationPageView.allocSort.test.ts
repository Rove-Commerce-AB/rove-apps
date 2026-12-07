import { describe, expect, it } from "vitest";
import { averageAllocationPctForward } from "./allocationPageView";

describe("averageAllocationPctForward", () => {
  const weeks = [
    { year: 2026, week: 10 },
    { year: 2026, week: 11 },
    { year: 2026, week: 12 },
    { year: 2026, week: 13 },
    { year: 2026, week: 14 },
  ];

  it("weights by capacity over the forward window from current week", () => {
    const details = [
      { total: 40, available: 40 }, // week 10 — before current
      { total: 20, available: 40 }, // 11
      { total: 40, available: 40 }, // 12
      { total: 0, available: 20 }, // 13
      { total: 40, available: 40 }, // 14 — outside 3w window
    ];
    // current=11, window=3 → weeks 11–13: (20+40+0)/(40+40+20) = 60/100
    expect(
      averageAllocationPctForward(weeks, details, 2026, 11, 3)
    ).toBe(60);
  });

  it("returns null when no capacity in window", () => {
    const details = weeks.map(() => ({ total: 0, available: 0 }));
    expect(
      averageAllocationPctForward(weeks, details, 2026, 11, 4)
    ).toBeNull();
  });

  it("uses earliest weeks >= current when current week is not loaded", () => {
    const details = [
      { total: 10, available: 40 },
      { total: 20, available: 40 },
      { total: 30, available: 40 },
      { total: 40, available: 40 },
      { total: 50, available: 40 },
    ];
    // current=9 (not in list), window=2 → weeks 10–11: (10+20)/80 = 38
    expect(
      averageAllocationPctForward(weeks, details, 2026, 9, 2)
    ).toBe(38);
  });
});
