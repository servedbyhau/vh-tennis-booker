import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { FilterSelect } from "./FilterSelect";

const KINDS = [
  { id: "all", label: "Tất cả", count: 4 },
  { id: "upcoming", label: "Sắp tới", count: 3 },
  { id: "cancelled", label: "Đã hủy", count: 1 },
] as const;

function renderSelect(onChange = vi.fn()) {
  render(<FilterSelect label="Loại vé" items={KINDS} selected="upcoming" onChange={onChange} />);
  return onChange;
}

function button() {
  return screen.getByRole("button", { name: /Loại vé/ });
}

describe("FilterSelect", () => {
  it("shows the choice in force and its count, named by what it filters", () => {
    renderSelect();

    expect(button()).toHaveAccessibleName("Sắp tới 3 Loại vé");
    expect(button()).toHaveAttribute("aria-expanded", "false");
  });

  it("drops down every choice with its count, the one in force ticked", () => {
    renderSelect();

    fireEvent.click(button());

    const list = screen.getByRole("listbox");
    expect(
      within(list)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Tất cả 4", "Sắp tới 3", "Đã hủy 1"]);
    expect(within(list).getByRole("option", { name: "Sắp tới 3" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("reports the choice pressed and closes", () => {
    const onChange = renderSelect();

    fireEvent.click(button());
    fireEvent.click(screen.getByRole("option", { name: "Đã hủy 1" }));

    expect(onChange).toHaveBeenCalledWith("cancelled");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("closes with Escape, the choice kept", () => {
    const onChange = renderSelect();

    fireEvent.click(button());
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("breaks no accessibility rule, shut or open", async () => {
    renderSelect();
    await expectNoAxeViolations();

    fireEvent.click(button());
    await expectNoAxeViolations();
  });
});
