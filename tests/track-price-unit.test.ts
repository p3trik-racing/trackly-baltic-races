import { describe, expect, it } from "bun:test";
import { hourlyFromUnit, unitPrice, unitPriceLabel } from "../src/lib/tracks";

const t = (k: string, p?: Record<string, unknown>) => `${k}:${p?.["price"]}${p?.["n"] ? `:${p["n"]}` : ""}`;

describe("track price unit", () => {
  it("shows the hourly price split by unit", () => {
    expect(unitPrice(200, 60)).toBe(200);
    expect(unitPrice(200, 30)).toBe(100);
    expect(unitPrice(200, 15)).toBe(50);
    expect(unitPrice(200, 10)).toBe(33.33);
  });
  it("converts an entered unit price back to hourly", () => {
    expect(hourlyFromUnit(5, 10)).toBe(30);
    expect(hourlyFromUnit(5.55, 10)).toBe(33.3);
    expect(unitPrice(hourlyFromUnit(5.55, 10), 10)).toBe(5.55);
  });
  it("keeps the per-hour wording for 60 and uses minutes otherwise", () => {
    expect(unitPriceLabel(t, 60, 60)).toBe("tracks.perHour:€60");
    expect(unitPriceLabel(t, 60, 10, true)).toBe("tracks.fromPerMinutes:€10:10");
  });
});
