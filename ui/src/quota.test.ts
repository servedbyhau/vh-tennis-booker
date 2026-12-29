import { describe, expect, it } from "vitest";
import { markOf, readingOf } from "./quota";
import { quotaRead } from "./test/customers";

describe("readingOf", () => {
  it("returns the sport's own read of the month", () => {
    const tennis = quotaRead("tennis", 3);
    expect(readingOf([quotaRead("tennis", 1, "2026-09"), tennis], "2026-10", "tennis")).toBe(
      tennis,
    );
  });

  it("counts none used of a sport the month's reads left out, as of its last read", () => {
    const quota = [
      quotaRead("tennis", 3),
      { ...quotaRead("badminton", 2), read_at: "2026-10-16T21:05:00.000" },
    ];
    expect(readingOf(quota, "2026-10", "pickleball")).toEqual({
      utility: "pickleball",
      sport: "pickleball",
      month: "2026-10",
      used: 0,
      month_limit: 8,
      pending: 0,
      read_at: "2026-10-16T21:05:00.000",
    });
  });

  it("knows nothing of a month not read, or read without its sports", () => {
    expect(readingOf([quotaRead("tennis", 3, "2026-09")], "2026-10", "tennis")).toBeUndefined();
    const old = { ...quotaRead("tennis", 3), sport: null };
    expect(readingOf([old], "2026-10", "pickleball")).toBeUndefined();
  });
});

describe("markOf", () => {
  it("locks a full month, for now or for good, and warns at one left", () => {
    expect(markOf(quotaRead("tennis", 8))).toBe("full");
    expect(markOf({ ...quotaRead("tennis", 8), pending: 0 })).toBe("full");
    expect(markOf(quotaRead("tennis", 7))).toBe("few");
    expect(markOf(quotaRead("tennis", 6))).toBeNull();
  });
});
