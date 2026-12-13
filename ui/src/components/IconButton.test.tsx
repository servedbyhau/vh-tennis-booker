import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { IconButton } from "./IconButton";

describe("IconButton", () => {
  it("is named by its label and reports presses", () => {
    const onPress = vi.fn();
    render(<IconButton icon="edit" label="Sửa" onPress={onPress} />);

    const button = screen.getByRole("button", { name: "Sửa" });
    fireEvent.click(button);

    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveTextContent("");
    expect(onPress).toHaveBeenCalledOnce();
  });

  it("shows its label as a tooltip on keyboard focus", () => {
    render(<IconButton icon="edit" label="Sửa" />);

    act(() => {
      fireEvent.keyDown(document.body, { key: "Tab" });
      screen.getByRole("button", { name: "Sửa" }).focus();
    });

    expect(screen.getByRole("tooltip")).toHaveTextContent("Sửa");
  });

  it("breaks no accessibility rule", async () => {
    const { container } = render(<IconButton icon="remove" label="Xóa" variant="danger" />);

    await expectNoAxeViolations(container);
  });
});
