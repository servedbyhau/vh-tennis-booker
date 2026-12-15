import { describe, expect, it } from "vitest";
import { cn } from "./cn";

describe("cn", () => {
  it("joins classes and drops the false ones", () => {
    expect(cn("flex", false, undefined, "gap-2", { hidden: false, "font-medium": true })).toBe(
      "flex gap-2 font-medium",
    );
  });

  it("keeps the later of two classes of one property", () => {
    expect(cn("px-4 text-sm", "px-2")).toBe("text-sm px-2");
    expect(cn("bg-paper", "bg-tint")).toBe("bg-tint");
  });

  it("tells the tokens' type sizes from text colours", () => {
    expect(cn("text-md text-ink")).toBe("text-md text-ink");
    expect(cn("text-display text-muted", "text-sm")).toBe("text-muted text-sm");
  });
});
