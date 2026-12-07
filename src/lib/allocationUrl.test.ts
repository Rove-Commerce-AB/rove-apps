import { describe, expect, it } from "vitest";
import {
  buildAllocationSearch,
  readAllocationFilters,
} from "./allocationUrl";

describe("buildAllocationSearch", () => {
  it("omits default filter values", () => {
    expect(
      buildAllocationSearch(
        { year: 2026, from: 1, to: 10 },
        {
          team: [],
          role: [],
          prob: "weighted",
          projects: "all",
          bookedOnly: false,
        }
      )
    ).toBe("year=2026&from=1&to=10");
  });

  it("includes non-default filters and preserves extras", () => {
    expect(
      buildAllocationSearch(
        { year: 2026, from: 1, to: 10 },
        {
          team: ["t1", "t2"],
          role: ["r1"],
          prob: "none",
          projects: "hide100",
          bookedOnly: true,
        },
        "foo=bar"
      )
    ).toBe(
      "foo=bar&year=2026&from=1&to=10&team=t1%2Ct2&role=r1&prob=none&projects=hide100&bookedOnly=1"
    );
  });

  it("strips legacy unbooked param when applying filters", () => {
    expect(
      buildAllocationSearch(
        { year: 2026, from: 1, to: 10 },
        { bookedOnly: false },
        "unbooked=1"
      )
    ).toBe("year=2026&from=1&to=10");
  });

  it("includes availability view", () => {
    expect(
      buildAllocationSearch(
        { year: 2026, from: 1, to: 10 },
        { projects: "availability" }
      )
    ).toBe("year=2026&from=1&to=10&projects=availability");
  });
});

describe("readAllocationFilters", () => {
  it("reads filter params with defaults", () => {
    const params = new URLSearchParams(
      "team=t1,t2&prob=none&projects=hideNon100&bookedOnly=1"
    );
    expect(readAllocationFilters(params)).toEqual({
      team: ["t1", "t2"],
      role: [],
      prob: "none",
      projects: "hideNon100",
      bookedOnly: true,
      sort: "name",
      allocWeeks: 12,
    });
  });

  it("reads single team for backwards compatibility", () => {
    expect(readAllocationFilters(new URLSearchParams("team=t1"))).toEqual({
      team: ["t1"],
      role: [],
      prob: "weighted",
      projects: "all",
      bookedOnly: false,
      sort: "name",
      allocWeeks: 12,
    });
  });

  it("ignores legacy unbooked=1 (show-all is already the default)", () => {
    expect(
      readAllocationFilters(new URLSearchParams("unbooked=1"))
    ).toEqual({
      team: [],
      role: [],
      prob: "weighted",
      projects: "all",
      bookedOnly: false,
      sort: "name",
      allocWeeks: 12,
    });
  });

  it("reads availability view", () => {
    expect(
      readAllocationFilters(new URLSearchParams("projects=availability"))
    ).toEqual({
      team: [],
      role: [],
      prob: "weighted",
      projects: "availability",
      bookedOnly: false,
      sort: "name",
      allocWeeks: 12,
    });
  });

  it("reads allocation sort and weeks", () => {
    expect(
      readAllocationFilters(new URLSearchParams("sort=alloc&allocWeeks=8"))
    ).toEqual({
      team: [],
      role: [],
      prob: "weighted",
      projects: "all",
      bookedOnly: false,
      sort: "alloc",
      allocWeeks: 8,
    });
  });

  it("defaults allocWeeks to 12 when sort=alloc", () => {
    expect(readAllocationFilters(new URLSearchParams("sort=alloc"))).toEqual({
      team: [],
      role: [],
      prob: "weighted",
      projects: "all",
      bookedOnly: false,
      sort: "alloc",
      allocWeeks: 12,
    });
  });
});

describe("buildAllocationSearch sort params", () => {
  it("omits default name sort", () => {
    expect(
      buildAllocationSearch(
        { year: 2026, from: 1, to: 10 },
        { sort: "name", allocWeeks: 12 }
      )
    ).toBe("year=2026&from=1&to=10");
  });

  it("includes alloc sort and non-default weeks", () => {
    expect(
      buildAllocationSearch(
        { year: 2026, from: 1, to: 10 },
        { sort: "alloc", allocWeeks: 8 }
      )
    ).toBe("year=2026&from=1&to=10&sort=alloc&allocWeeks=8");
  });

  it("omits default 12 weeks when sort=alloc", () => {
    expect(
      buildAllocationSearch(
        { year: 2026, from: 1, to: 10 },
        { sort: "alloc", allocWeeks: 12 }
      )
    ).toBe("year=2026&from=1&to=10&sort=alloc");
  });
});
