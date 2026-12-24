import { describe, expect, it } from "vitest";
import {
  formatDate,
  addMinutes,
  courtName,
  formatClock,
  formatDecimal,
  formatSlot,
  formatTime,
  formatWeekday,
  dayPeriod,
  localToday,
  parseLocal,
  relativeDay,
  slotStart,
} from "./format";

describe("parseLocal", () => {
  it("reads a date-time with milliseconds as written", () => {
    expect(parseLocal("2026-10-14T06:00:06.123")).toEqual({
      year: 2026,
      month: 10,
      day: 14,
      hour: 6,
      minute: 0,
      second: 6,
    });
  });

  it("reads a date-time to the minute", () => {
    expect(parseLocal("2026-10-15T06:00")).toMatchObject({ hour: 6, minute: 0, second: 0 });
  });

  it("reads a date alone as its first moment, without shifting the day", () => {
    expect(parseLocal("2026-10-16")).toEqual({
      year: 2026,
      month: 10,
      day: 16,
      hour: 0,
      minute: 0,
      second: 0,
    });
  });

  it.each([
    "",
    "16/10/2026",
    "2026-10-16Z",
    "2026-10-16T06:00:00+07:00",
    "2026-02-30",
    "2026-13-01",
    "2026-10-16T24:00",
    "2026-10-16T06:60",
  ])("gives null for %j", (text) => {
    expect(parseLocal(text)).toBeNull();
  });
});

describe("dates", () => {
  it.each([
    ["2026-10-14", "vi", "Thứ Tư 14/10"],
    ["2026-10-14", "en", "Wednesday 14 Oct"],
    ["2026-10-18", "vi", "Chủ Nhật 18/10"],
    ["2026-10-18", "en", "Sunday 18 Oct"],
    ["2026-11-02", "vi", "Thứ Hai 02/11"],
    ["2026-11-02", "en", "Monday 2 Nov"],
    ["2026-12-31T23:59:59", "vi", "Thứ Năm 31/12"],
    ["2027-01-01T00:00:00", "en", "Friday 1 Jan"],
  ] as const)("writes %j long in %s as %j", (text, language, expected) => {
    expect(formatDate(text, language)).toBe(expected);
    expect(formatDate(text, language, "long")).toBe(expected);
  });

  it.each([
    ["2026-10-14", "vi", "T4 14/10"],
    ["2026-10-18", "vi", "CN 18/10"],
    ["2026-10-19T06:00", "vi", "T2 19/10"],
    ["2026-10-24", "vi", "T7 24/10"],
    ["2026-10-16T06:00:07.177", "vi", "T6 16/10"],
    ["2026-10-14", "en", "Wed 14 Oct"],
    ["2026-10-09", "en", "Fri 9 Oct"],
  ] as const)("writes %j short in %s as %j", (text, language, expected) => {
    expect(formatDate(text, language, "short")).toBe(expected);
  });

  it("shows a text it cannot read as it is", () => {
    expect(formatDate("soon", "vi")).toBe("soon");
    expect(formatDate("soon", "vi", "short")).toBe("soon");
    expect(formatDate("", "en", "short")).toBe("");
  });

  it("names a weekday in full, alone", () => {
    expect(formatWeekday("2026-10-14", "vi")).toBe("Thứ Tư");
    expect(formatWeekday("2026-10-18", "vi")).toBe("Chủ Nhật");
    expect(formatWeekday("2026-10-14", "en")).toBe("Wednesday");
    expect(formatWeekday("soon", "vi")).toBe("soon");
  });
});

describe("times", () => {
  it("writes 24-hour times with leading zeros", () => {
    expect(formatClock("2026-10-14T06:00:06.781")).toBe("06:00:06");
    expect(formatClock("2026-10-14T19:05")).toBe("19:05:00");
    expect(formatTime("2026-10-15T06:00")).toBe("06:00");
    expect(formatTime("2026-10-14T21:30:59")).toBe("21:30");
  });

  it("gives the first moment of a date alone", () => {
    expect(formatClock("2026-10-16")).toBe("00:00:00");
  });

  it("shows a text it cannot read as it is", () => {
    expect(formatClock("06:00")).toBe("06:00");
    expect(formatTime("later")).toBe("later");
  });
});

describe("addMinutes", () => {
  it("moves a config time on, round the clock", () => {
    expect(addMinutes("06:00", 5)).toBe("06:05");
    expect(addMinutes("05:58", 5)).toBe("06:03");
    expect(addMinutes("23:58", 5)).toBe("00:03");
    expect(addMinutes("00:02", -5)).toBe("23:57");
  });

  it("leaves a text it cannot read as it is", () => {
    expect(addMinutes("6 am", 5)).toBe("6 am");
  });
});

describe("numbers", () => {
  it.each([
    [7, "vi", "7,0"],
    [7, "en", "7.0"],
    [22.44, "vi", "22,4"],
    [4.25, "en", "4.3"],
    [0, "vi", "0,0"],
  ] as const)("formatDecimal(%j, %s) is %j", (value, language, expected) => {
    expect(formatDecimal(value, language)).toBe(expected);
  });
});

describe("dayPeriod", () => {
  it.each([
    ["2026-10-15T00:00", "morning"],
    ["2026-10-15T05:50", "morning"],
    ["2026-10-15T11:59:59", "morning"],
    ["2026-10-15T12:00", "afternoon"],
    ["2026-10-15T17:59", "afternoon"],
    ["2026-10-15T18:00", "evening"],
    ["2026-10-15T23:59", "evening"],
  ] as const)("puts %j in the %s", (text, period) => {
    expect(dayPeriod(text)).toBe(period);
  });

  it("gives null for a text it cannot read", () => {
    expect(dayPeriod("06:00")).toBeNull();
  });
});

describe("relativeDay", () => {
  it.each([
    ["2026-10-14T06:00:07", "2026-10-15", "yesterday"],
    ["2026-10-15", "2026-10-15", "today"],
    ["2026-10-16T06:00", "2026-10-15", "tomorrow"],
    ["2026-11-01", "2026-10-31", "tomorrow"],
    ["2026-12-31T23:59", "2027-01-01", "yesterday"],
    ["2026-10-17", "2026-10-15", null],
    ["2026-10-13", "2026-10-15", null],
  ] as const)("names %j from %j as %j", (text, today, expected) => {
    expect(relativeDay(text, today)).toBe(expected);
  });

  it("gives null for a text it cannot read", () => {
    expect(relativeDay("tomorrow", "2026-10-15")).toBeNull();
    expect(relativeDay("2026-10-15", "today")).toBeNull();
  });
});

describe("localToday", () => {
  it("writes this machine's date with leading zeros", () => {
    expect(localToday(new Date(2026, 9, 5, 23, 59))).toBe("2026-10-05");
    expect(localToday(new Date(2027, 0, 1, 0, 0))).toBe("2027-01-01");
  });
});

describe("slots and courts", () => {
  it("writes a slot with a dash and no spaces", () => {
    expect(formatSlot("18:00 - 19:00")).toBe("18:00–19:00");
    expect(formatSlot("06:00-07:00")).toBe("06:00–07:00");
    expect(formatSlot("soon")).toBe("soon");
  });

  it("gives the start of a slot", () => {
    expect(slotStart("18:00 - 19:00")).toBe("18:00");
    expect(slotStart("soon")).toBe("soon");
  });

  it("shortens a court to its name", () => {
    expect(courtName("S6 - Sân tennis")).toBe("S6");
    expect(courtName("S10 - Sân tennis")).toBe("S10");
    expect(courtName("Sân trung tâm")).toBe("Sân trung tâm");
    expect(courtName(" - Sân tennis")).toBe(" - Sân tennis");
  });
});
