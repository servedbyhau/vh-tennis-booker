import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { Switch } from "./Switch";

describe("Switch", () => {
  it("is named by its words and announces its state", () => {
    render(<Switch isSelected>Tự đặt lúc 06:00</Switch>);

    expect(screen.getByRole("switch", { name: "Tự đặt lúc 06:00" })).toBeChecked();
  });

  it("asks for the other state when pressed", () => {
    const onChange = vi.fn();
    render(
      <Switch isSelected={false} onChange={onChange}>
        Tự đặt lúc 06:00
      </Switch>,
    );

    const control = screen.getByRole("switch", { name: "Tự đặt lúc 06:00" });
    expect(control).not.toBeChecked();
    fireEvent.click(control);

    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("is disabled when asked", () => {
    render(
      <Switch isSelected isDisabled>
        Tự đặt lúc 06:00
      </Switch>,
    );

    expect(screen.getByRole("switch", { name: "Tự đặt lúc 06:00" })).toBeDisabled();
  });

  it("takes its name from aria-label where the row shows the words", () => {
    render(<Switch aria-label="Thông báo Windows" isSelected={false} />);

    expect(screen.getByRole("switch", { name: "Thông báo Windows" })).not.toBeChecked();
  });

  it("breaks no accessibility rule", async () => {
    const { container } = render(
      <Switch isSelected description="Máy tính tự thức dậy lúc 05:45">
        Tự đặt lúc 06:00
      </Switch>,
    );

    await expectNoAxeViolations(container);
  });
});
