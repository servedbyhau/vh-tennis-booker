import { describe, expect, it } from "vitest";
import i18n from "./i18n";
import { runMark, runOrigin, runStamp } from "./runs";

const vi_ = i18n.getFixedT("vi");
const en = i18n.getFixedT("en");

const run = (fields: Partial<Parameters<typeof runStamp>[1]>) => ({
  dry_run: false,
  status: "ok",
  booked: 2,
  total: 2,
  ...fields,
});

describe("runStamp", () => {
  it.each([
    [run({}), "Đã đặt 2/2", "success"],
    [run({ status: "partial", booked: 1 }), "Đặt được 1/2", "warning"],
    [run({ status: "failed", booked: 0 }), "Không được 0/2", "danger"],
    [run({ status: "failed", booked: 0, total: 0 }), "Không đặt được", "danger"],
    [run({ dry_run: true }), "Chạy thử đạt", "neutral"],
    [run({ dry_run: true, status: "partial", booked: 1 }), "Chạy thử đạt 1/2", "warning"],
    [run({ dry_run: true, status: "failed", booked: 0, total: 0 }), "Chạy thử lỗi", "danger"],
    [run({ status: "interrupted", booked: 1 }), "Đã dừng", "warning"],
    [run({ status: "running", booked: 0, total: 0 }), "Đang chạy", "info"],
  ])("stamps %j as %j", (counts, text, tone) => {
    expect(runStamp(vi_, counts)).toEqual({ text, tone });
  });

  it("stamps in English", () => {
    expect(runStamp(en, run({})).text).toBe("Booked 2/2");
    expect(runStamp(en, run({ status: "failed", booked: 0 })).text).toBe("Not booked 0/2");
    expect(runStamp(en, run({ dry_run: true, booked: 0 })).text).toBe("Dry run failed");
  });
});

describe("runMark", () => {
  it.each([
    [run({}), "2/2", "success"],
    [run({ status: "partial", booked: 1 }), "1/2", "warning"],
    [run({ status: "failed", booked: 0 }), "0/2", "danger"],
    [run({ status: "failed", booked: 0, total: 0 }), "✕", "danger"],
    [run({ dry_run: true }), "Thử", "neutral"],
    [run({ dry_run: true, status: "partial", booked: 1 }), "Thử 1/2", "warning"],
    [run({ dry_run: true, status: "failed", booked: 0, total: 0 }), "Thử ✕", "danger"],
    [run({ status: "interrupted", booked: 1 }), "Dừng", "warning"],
    [run({ status: "running", booked: 0, total: 0 }), "Đang chạy", "info"],
  ])("marks %j as %j", (counts, text, tone) => {
    expect(runMark(vi_, counts)).toEqual({ text, tone });
  });

  it("marks a dry run in English", () => {
    expect(runMark(en, run({ dry_run: true })).text).toBe("Dry");
  });
});

describe("runOrigin", () => {
  it("says how a run started, and an unknown value", () => {
    expect(runOrigin(vi_, "scheduled")).toBe("theo hẹn giờ");
    expect(runOrigin(vi_, "manual")).toBe("chạy tay");
    expect(runOrigin(en, "dry_run")).toBe("dry run");
    expect(runOrigin(vi_, "cron")).toBe("không rõ");
  });
});
