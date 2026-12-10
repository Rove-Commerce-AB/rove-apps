import { describe, expect, it } from "vitest";
import { hubspotScanPlatformMismatch } from "@/lib/radar/hubspotCrmTypes";

describe("hubspotScanPlatformMismatch", () => {
  it("returns false when either side is empty", () => {
    expect(hubspotScanPlatformMismatch([], ["Litium 8"])).toBe(false);
    expect(hubspotScanPlatformMismatch(["Litium"], [])).toBe(false);
  });

  it("returns false when families overlap", () => {
    expect(
      hubspotScanPlatformMismatch(["Litium - old version"], ["Litium 8 React"])
    ).toBe(false);
    expect(
      hubspotScanPlatformMismatch(["Shopify Plus"], ["Shopify"])
    ).toBe(false);
  });

  it("returns true when families differ", () => {
    expect(
      hubspotScanPlatformMismatch(["Litium"], ["Shopify", "Centra"])
    ).toBe(true);
    expect(
      hubspotScanPlatformMismatch(["InRiver"], ["Litium 8"])
    ).toBe(true);
  });
});
