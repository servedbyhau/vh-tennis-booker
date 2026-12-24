import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { Menu } from "./Menu";

function renderMenu(onCopy = vi.fn(), onCancel = vi.fn()) {
  render(
    <Menu
      label="Việc khác"
      actions={[
        { label: "Hủy vé", icon: "cancel", danger: true, onAction: onCancel },
        { label: "Lưu ảnh", icon: "save", href: "/ve.png", download: "ve.png" },
        { label: "Sao chép thông tin", onAction: onCopy },
      ]}
    />,
  );
  return { onCopy, onCancel };
}

function open() {
  fireEvent.click(screen.getByRole("button", { name: "Việc khác" }));
  return screen.getByRole("menu", { name: "Việc khác" });
}

describe("Menu", () => {
  it("opens its actions under its button, what cannot be undone last after a rule", () => {
    renderMenu();
    const button = screen.getByRole("button", { name: "Việc khác" });
    expect(button).toHaveAttribute("aria-expanded", "false");

    const menu = open();

    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Lưu ảnh", "Sao chép thông tin", "Hủy vé"]);
    expect(within(menu).getByRole("separator")).toBeInTheDocument();
  });

  it("does what an item says once pressed, and closes", () => {
    const { onCopy, onCancel } = renderMenu();

    fireEvent.click(within(open()).getByRole("menuitem", { name: "Sao chép thông tin" }));

    expect(onCopy).toHaveBeenCalledOnce();
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("saves a file from an item that links to it", () => {
    renderMenu();

    const save = within(open()).getByRole("menuitem", { name: "Lưu ảnh" });

    expect(save).toHaveAttribute("href", "/ve.png");
    expect(save).toHaveAttribute("download", "ve.png");
  });

  it("breaks no accessibility rule, open or shut", async () => {
    renderMenu();
    await expectNoAxeViolations();

    open();
    await expectNoAxeViolations();
  });
});
