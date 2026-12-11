import { describe, expect, it } from "vitest";
import { barPercent, dailySeries, FAN_SUBSCRIPTION_CREATOR_PERCENT, revenueCurrencies, seriesTotal, shownAvailable } from "./revenue-rules";

const row = (day: string, minor: string, kind: "live" | "post" | "profile" = "live", currency = "USD") => ({ day, kind, currency, exponent: 2, minor });
describe("revenue dashboard", () => {
  it("builds one point per day ending today, with zeros and no invented amount", () => {
    const points = dailySeries([row("2026-12-09", "150"), row("2026-12-09", "50", "post"), row("2026-12-11", "20"), row("2026-11-01", "999"), row("2026-12-10", "70", "live", "EUR")], "USD", "2026-12-11", 7);
    expect(points.map((p) => p.day)).toEqual(["2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]);
    expect(points.map((p) => p.minor)).toEqual([0n, 0n, 0n, 0n, 200n, 0n, 20n]);
    expect(seriesTotal(points)).toBe(220n);
    expect(seriesTotal(dailySeries([], "USD", "2026-12-11", 30))).toBe(0n);
  });
  it("scales bars on the best day and hides empty days", () => {
    expect(barPercent(0n, 200n)).toBe(0);
    expect(barPercent(200n, 200n)).toBe(100);
    expect(barPercent(1n, 1000n)).toBe(4);
  });
  it("never shows a negative available balance", () => {
    expect(shownAvailable("-500")).toBe("0");
    expect(shownAvailable("2000")).toBe("2000");
  });
  it("lists no currency when nothing was earned", () => {
    expect(revenueCurrencies({ balances: [], daily: [], sources: [] })).toEqual([]);
  });
  it("keeps the founder's announced fan subscription share", () => {
    expect(FAN_SUBSCRIPTION_CREATOR_PERCENT).toBe(70);
  });
});
