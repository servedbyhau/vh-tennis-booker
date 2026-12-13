import { fireEvent } from "@testing-library/react";

/** Press beside a dialog, on the dimmed page around it, as a mouse would. */
export function pressBeside(dialog: HTMLElement): void {
  const overlay = dialog.parentElement?.parentElement;
  if (!overlay) {
    throw new Error("the dialog is not in an overlay");
  }
  fireEvent.pointerDown(overlay, { button: 0, pointerId: 1, pointerType: "mouse" });
  fireEvent.pointerUp(overlay, { button: 0, pointerId: 1, pointerType: "mouse" });
  fireEvent.click(overlay);
}
