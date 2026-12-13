import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { pressBeside } from "../test/dialog";
import { Button } from "./Button";
import { Dialog } from "./Dialog";

describe("Dialog", () => {
  it("is named by its title, closes with its button and Escape", () => {
    const onClose = vi.fn();
    render(
      <Dialog title="18:00–19:00 · Tennis S6" meta="1/4" onClose={onClose}>
        Ảnh vé
      </Dialog>,
    );

    const dialog = screen.getByRole("dialog", { name: "18:00–19:00 · Tennis S6" });
    expect(dialog).toHaveTextContent("1/4");
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    fireEvent.keyDown(dialog, { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("closes with a press beside it", () => {
    const onClose = vi.fn();
    render(
      <Dialog title="Vé" onClose={onClose}>
        Ảnh vé
      </Dialog>,
    );

    pressBeside(screen.getByRole("dialog"));

    expect(onClose).toHaveBeenCalledOnce();
  });

  it("asks without a close button, kept by a press beside it", async () => {
    const onClose = vi.fn();
    render(
      <Dialog
        role="alertdialog"
        title="Xóa Anh An?"
        onClose={onClose}
        footer={
          <>
            <Button autoFocus onPress={onClose}>
              Giữ lại
            </Button>
            <Button variant="danger">Xóa</Button>
          </>
        }
      >
        Mật khẩu đã lưu cũng mất.
      </Dialog>,
    );

    const question = screen.getByRole("alertdialog", { name: "Xóa Anh An?" });
    expect(screen.queryByRole("button", { name: "Đóng" })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Giữ lại" })).toHaveFocus());
    pressBeside(question);

    expect(onClose).not.toHaveBeenCalled();
  });

  it("breaks no accessibility rule", async () => {
    render(
      <Dialog title="Vé" footer={<Button>Lưu vé</Button>} onClose={() => {}}>
        Ảnh vé
      </Dialog>,
    );

    await expectNoAxeViolations(document.body);
  });
});
