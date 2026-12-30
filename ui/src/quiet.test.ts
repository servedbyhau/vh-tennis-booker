import { describe, expect, it } from "vitest";
import { inQuietTime, inTaskTime, quietEnd, taskTimeStart } from "./quiet";

describe("quiet time", () => {
  it("ends 5 minutes after the start", () => {
    expect(quietEnd("06:00")).toBe("06:05");
  });

  it.each([
    [5, 44, false],
    [5, 45, true],
    [6, 0, true],
    [6, 4, true],
    [6, 5, false],
    [16, 0, false],
  ])("at %i:%i is %s from the wake time 05:45 to 06:05", (hours, minutes, quiet) => {
    expect(inQuietTime(new Date(2026, 10, 4, hours, minutes), "05:45", "06:00")).toBe(quiet);
  });
});

describe("task time", () => {
  it("begins half an hour before the wake time", () => {
    expect(taskTimeStart("05:45")).toBe("05:15");
  });

  it.each([
    [5, 14, false],
    [5, 15, true],
    [5, 50, true],
    [6, 4, true],
    [6, 5, false],
  ])("at %i:%i is %s from 05:15 to 06:05", (hours, minutes, locked) => {
    expect(inTaskTime(new Date(2026, 10, 4, hours, minutes), "05:45", "06:00")).toBe(locked);
  });

  it("begins the evening before a wake time past midnight", () => {
    expect(inTaskTime(new Date(2026, 10, 4, 23, 50), "00:10", "00:30")).toBe(true);
    expect(inTaskTime(new Date(2026, 10, 4, 0, 20), "00:10", "00:30")).toBe(true);
    expect(inTaskTime(new Date(2026, 10, 4, 23, 30), "00:10", "00:30")).toBe(false);
  });
});
