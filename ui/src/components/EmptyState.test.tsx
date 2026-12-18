import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";

describe("EmptyState", () => {
  it("says there is none, why, and offers the way to some", () => {
    render(
      <EmptyState
        icon="refresh"
        title="Chưa đọc hạn mức"
        description="Hạn mức được đọc ở mỗi lượt 06:00, hoặc ngay bây giờ."
        action={<Button>Đọc lại hạn mức</Button>}
      />,
    );

    expect(screen.getByText("Chưa đọc hạn mức")).toBeInTheDocument();
    expect(screen.getByText(/^Hạn mức được đọc/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Đọc lại hạn mức" })).toBeInTheDocument();
  });

  it("breaks no accessibility rule", async () => {
    const { container } = render(<EmptyState title="Chưa có vé nào" />);

    await expectNoAxeViolations(container);
  });
});
