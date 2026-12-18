import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { Checkbox } from "./Checkbox";

describe("Checkbox", () => {
  it("is named by its words and reports a tick", () => {
    const onChange = vi.fn();
    render(<Checkbox onChange={onChange}>Xem cả chạy thử</Checkbox>);

    const box = screen.getByRole("checkbox", { name: "Xem cả chạy thử" });
    expect(box).not.toBeChecked();
    fireEvent.click(box);

    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("shows some of a group ticked", () => {
    render(<Checkbox isIndeterminate aria-label="Chọn cả ngày" />);

    expect(screen.getByRole("checkbox", { name: "Chọn cả ngày" })).toBePartiallyChecked();
  });

  it("breaks no accessibility rule", async () => {
    const { container } = render(
      <>
        <Checkbox isSelected>Đã gửi cho khách</Checkbox>
        <Checkbox aria-label="Chọn vé 18:00–19:00" />
        <Checkbox isDisabled>Đọc lại</Checkbox>
      </>,
    );

    await expectNoAxeViolations(container);
  });
});
