import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { Alert } from "./Alert";
import { Button } from "./Button";

describe("Alert", () => {
  it("says what happened and why, with the fix beside it", () => {
    const onPress = vi.fn();
    render(
      <Alert
        tone="danger"
        title="Máy 2 chưa có tài khoản"
        action={<Button onPress={onPress}>Chọn tài khoản</Button>}
      >
        Không có tài khoản, máy này không đặt được lúc 06:00.
      </Alert>,
    );

    expect(screen.getByText("Máy 2 chưa có tài khoản")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Chọn tài khoản" }));

    expect(onPress).toHaveBeenCalledOnce();
  });

  it("speaks up only when asked", () => {
    const { rerender } = render(<Alert tone="warning" title="Còn 1 vé" />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    rerender(<Alert tone="danger" title="Không lưu được" role="alert" />);

    expect(screen.getByRole("alert")).toHaveTextContent("Không lưu được");
  });

  it("breaks no accessibility rule", async () => {
    const { container } = render(
      <Alert tone="info" title="Đang đọc hạn mức" action={<Button>Dừng</Button>}>
        Khoảng 1 phút mỗi tài khoản.
      </Alert>,
    );

    await expectNoAxeViolations(container);
  });
});
