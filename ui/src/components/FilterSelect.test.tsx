import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { FilterSelect } from "./FilterSelect";

const KINDS = [
  { id: "all", label: "Tất cả" },
  { id: "upcoming", label: "Sắp tới" },
  { id: "cancelled", label: "Đã hủy" },
] as const;

function renderSelect(onChange = vi.fn()) {
  render(<FilterSelect label="Loại vé" items={KINDS} selected="upcoming" onChange={onChange} />);
  return onChange;
}

function button() {
  return screen.getByRole("button", { name: /Loại vé/ });
}

describe("FilterSelect", () => {
  it("shows the choice in force, named by what it filters", () => {
    renderSelect();

    expect(button()).toHaveAccessibleName("Sắp tới Loại vé");
    expect(button()).toHaveAttribute("aria-expanded", "false");
  });

  it("drops down every choice, the one in force ticked", () => {
    renderSelect();

    fireEvent.click(button());

    const list = screen.getByRole("listbox");
    expect(
      within(list)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Tất cả", "Sắp tới", "Đã hủy"]);
    expect(within(list).getByRole("option", { name: "Sắp tới" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("reports the choice pressed and closes", () => {
    const onChange = renderSelect();

    fireEvent.click(button());
    fireEvent.click(screen.getByRole("option", { name: "Đã hủy" }));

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
