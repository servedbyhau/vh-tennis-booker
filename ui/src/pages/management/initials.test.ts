import { describe, expect, it } from "vitest";
import { initialsOf } from "./initials";

describe("initialsOf", () => {
  it("takes the first letter of the first and the last word", () => {
    expect(initialsOf("Đức Huy")).toBe("ĐH");
    expect(initialsOf("Nguyễn Thị Lan Anh")).toBe("NA");
  });

  it("takes the first two letters of a single word", () => {
    expect(initialsOf("BONBON")).toBe("BO");
    expect(initialsOf("an")).toBe("AN");
  });

  it("keeps up to three characters of a code, so that codes stay apart", () => {
    expect(initialsOf("D-21")).toBe("D21");
    expect(initialsOf("D-22")).toBe("D22");
    expect(initialsOf("A1205")).toBe("A12");
  });

  it("leaves out what is not a letter or a digit", () => {
    expect(initialsOf("  (Minh)  Trí ")).toBe("MT");
  });

  it("is empty for a name without letters", () => {
    expect(initialsOf("")).toBe("");
    expect(initialsOf(" - ")).toBe("");
  });
});
