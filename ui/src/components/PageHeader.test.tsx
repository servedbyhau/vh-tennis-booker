import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { Button } from "./Button";
import { PageHeader } from "./PageHeader";

describe("PageHeader", () => {
  it("names the page and the window, with its actions", () => {
    render(
      <PageHeader
        title="Lịch đặt"
        description="Mỗi máy đặt một sân lúc 06:00."
        actions={<Button>Chạy thử</Button>}
      />,
    );

    expect(screen.getByRole("heading", { level: 1, name: "Lịch đặt" })).toBeInTheDocument();
    expect(screen.getByText("Mỗi máy đặt một sân lúc 06:00.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chạy thử" })).toBeInTheDocument();
    expect(document.title).toBe("Lịch đặt · Court Booker");
  });

  it("breaks no accessibility rule", async () => {
    const { container } = render(<PageHeader title="Hôm nay" />);

    await expectNoAxeViolations(container);
  });
});
