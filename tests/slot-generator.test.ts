import { describe, expect, it } from "bun:test";
import { planSlots, slotPriceFromRules, type PriceRule } from "../src/lib/tracks";

// 2026-12-21 is a Monday, 2026-12-26 a Saturday.
const rules: PriceRule[] = [{ days: [1, 2, 3, 4, 5], start_time: "10:00:00", end_time: "12:00:00", price_per_hour: 120, label: null }];

describe("bulk slot generator", () => {
  it("fills each rule's hours back to back on the rule's weekdays only", () => {
    const p = planSlots(rules, "2026-12-21", "2026-12-27", 30, []);
    expect(p.days).toBe(5);
    expect(p.rows.length).toBe(20);
    expect(p.rows[0]).toEqual({ date: "2026-12-21", start_time: "10:00", end_time: "10:30" });
    expect(p.rows[3]).toEqual({ date: "2026-12-21", start_time: "11:30", end_time: "12:00" });
    expect(p.rows.some((r) => r.date === "2026-12-26" || r.date === "2026-12-27")).toBe(false);
  });

  it("skips slots that overlap an existing slot, but not cancelled ones", () => {
    const p = planSlots(rules, "2026-12-21", "2026-12-21", 30, [
      { date: "2026-12-21", start_time: "10:15:00", end_time: "10:45:00", status: "booked" },
      { date: "2026-12-21", start_time: "11:30:00", end_time: "12:00:00", status: "cancelled" },
    ]);
    expect(p.skipped).toBe(2);
    expect(p.rows.map((r) => r.start_time)).toEqual(["11:00", "11:30"]);
  });

  it("does not create a slot that would run past closing time", () => {
    const p = planSlots([{ ...rules[0]!, end_time: "10:50" }], "2026-12-21", "2026-12-21", 20, []);
    expect(p.rows.map((r) => r.end_time)).toEqual(["10:20", "10:40"]);
  });

  it("prefills the slot price from the hourly rule", () => {
    expect(slotPriceFromRules(rules, "2026-12-21", "2026-12-27", 10)).toBe(20);
    expect(slotPriceFromRules(rules, "2026-12-26", "2026-12-27", 10)).toBeNull();
  });
});
