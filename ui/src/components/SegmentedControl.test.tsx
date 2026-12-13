import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { SegmentedControl } from "./SegmentedControl";

const VIEWS = [
  { id: "list", label: "Danh sách" },
  { id: "week", label: "Tuần" },
] as const;

describe("SegmentedControl", () => {
  it("marks the one chosen and reports another", () => {
    const onChange = vi.fn();
    render(<SegmentedControl label="Cách xem" segments={VIEWS} value="list" onChange={onChange} />);

    expect(screen.getByRole("radio", { name: "Danh sách" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Tuần" }));

    expect(onChange).toHaveBeenCalledWith("week");
  });

  it("keeps the one chosen when pressed again", () => {
    const onChange = vi.fn();
    render(<SegmentedControl label="Cách xem" segments={VIEWS} value="list" onChange={onChange} />);

    fireEvent.click(screen.getByRole("radio", { name: "Danh sách" }));

    expect(onChange).not.toHaveBeenCalled();
  });

  it("breaks no accessibility rule", async () => {
    const { container } = render(
      <SegmentedControl label="Cách xem" segments={VIEWS} value="week" onChange={() => {}} />,
    );

    await expectNoAxeViolations(container);
  });
});
