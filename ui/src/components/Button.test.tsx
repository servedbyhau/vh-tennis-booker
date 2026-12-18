import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { Button } from "./Button";

describe("Button", () => {
  it("is a plain button that reports presses", () => {
    const onPress = vi.fn();
    render(<Button onPress={onPress}>Chạy thử</Button>);

    const button = screen.getByRole("button", { name: "Chạy thử" });
    fireEvent.click(button);

    expect(button).toHaveAttribute("type", "button");
    expect(onPress).toHaveBeenCalledOnce();
  });

  it("can submit a form when asked", () => {
    render(
      <Button type="submit" variant="primary">
        Lưu thay đổi
      </Button>,
    );

    expect(screen.getByRole("button", { name: "Lưu thay đổi" })).toHaveAttribute("type", "submit");
  });

  it("ignores presses while disabled", () => {
    const onPress = vi.fn();
    render(
      <Button isDisabled onPress={onPress}>
        Chạy thử
      </Button>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Chạy thử" }));

    expect(screen.getByRole("button", { name: "Chạy thử" })).toBeDisabled();
    expect(onPress).not.toHaveBeenCalled();
  });

  it("takes the style of its variant and size", () => {
    render(
      <Button variant="danger" size="small">
        Xóa
      </Button>,
    );

    const remove = screen.getByRole("button", { name: "Xóa" });
    expect(remove).toHaveAttribute("data-variant", "danger");
    expect(remove).toHaveAttribute("data-size", "small");
  });

  it("breaks no accessibility rule", async () => {
    const { container } = render(
      <>
        <Button variant="primary">Lưu</Button>
        <Button>Không lưu</Button>
        <Button variant="danger">Hủy vé</Button>
        <Button variant="quiet" isDisabled>
          Đọc lại
        </Button>
      </>,
    );

    await expectNoAxeViolations(container);
  });
});
