import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { StatusBadge } from "./StatusBadge";

describe("StatusBadge", () => {
  it.each(["success", "warning", "danger", "info", "neutral"] as const)(
    "shows a %s status with its icon and words",
    (tone) => {
      render(<StatusBadge tone={tone}>Sẵn sàng</StatusBadge>);

      const badge = screen.getByText("Sẵn sàng");
      expect(badge).toHaveAttribute("data-tone", tone);
      expect(badge.querySelector("svg")).not.toBeNull();
    },
  );

  it("breaks no accessibility rule", async () => {
    const { container } = render(<StatusBadge tone="danger">Thiếu tài khoản</StatusBadge>);

    await expectNoAxeViolations(container);
  });
});
