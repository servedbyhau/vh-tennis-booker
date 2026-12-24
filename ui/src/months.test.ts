import { describe, expect, it } from "vitest";
import { addMonths, daysOf, thisMonth } from "./months";

describe("months", () => {
  it("names the month of a day", () => {
    expect(thisMonth("2026-12-24")).toBe("2026-12");
  });

  it.each([
    ["2026-12", 1, "2027-01"],
    ["2026-01", -1, "2025-12"],
    ["2026-10", -12, "2025-10"],
    ["2026-10", 0, "2026-10"],
  ])("moves %s by %i to %s", (month, by, moved) => {
    expect(addMonths(month, by)).toBe(moved);
  });

  it.each([
    ["2026-02", 28],
    ["2028-02", 29],
    ["2026-04", 30],
    ["2026-12", 31],
  ])("lists every day of %s", (month, count) => {
    const days = daysOf(month);
    expect(days).toHaveLength(count);
    expect(days[0]).toBe(`${month}-01`);
    expect(days.at(-1)).toBe(`${month}-${count}`);
  });
});
