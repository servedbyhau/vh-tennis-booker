import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Dialog as AriaDialog, Heading, Modal, ModalOverlay } from "react-aria-components";
import { cn } from "../cn";
import { IconButton } from "./IconButton";

interface DialogProps {
  /** The title in the dialog's head, which names it for screen readers. */
  title: ReactNode;
  /** Words beside the title, such as "2/5" of the tickets shown one by one. */
  meta?: ReactNode;
  /** Its buttons, right in the foot: the safe one first, the one that acts last. */
  footer?: ReactNode;
  /**
   * `alertdialog` asks before what cannot be undone: no close button and no press outside
   * closes it, only its own answers or Escape. `dialog` shows or edits something.
   */
  role?: "dialog" | "alertdialog";
  /** `wide` for a picture or a list beside the words. */
  size?: "normal" | "wide";
  /** Called once it is to close: Escape, the close button, or a press outside a `dialog`. */
  onClose: () => void;
  children: ReactNode;
}

/**
 * A window over the page, open while rendered: the page behind cannot be used meanwhile,
 * Tab stays inside it, and focus goes back to where it was once it closes. Its head holds the
 * title and the close button, its foot the actions. Give the first control to focus
 * `autoFocus`, else the dialog itself takes focus.
 */
export function Dialog({
  title,
  meta,
  footer,
  role = "dialog",
  size = "normal",
  onClose,
  children,
}: DialogProps) {
  const { t } = useTranslation();
  const alert = role === "alertdialog";
  return (
    <ModalOverlay
      isOpen
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      isDismissable={!alert}
      className="fixed inset-0 z-10 grid place-items-center bg-backdrop p-6"
    >
      <Modal
        className={cn(
          "flex max-h-[calc(100vh-3rem)] w-full rounded-card bg-paper shadow-dialog",
          size === "wide" ? "max-w-[720px]" : "max-w-[480px]",
        )}
      >
        <AriaDialog role={role} className="flex min-h-0 w-full flex-col outline-none">
          <header className="flex items-center gap-3 border-b border-hairline py-3 pr-3 pl-6">
            <Heading slot="title" className="m-0 flex-auto text-lg leading-tight font-semibold">
              {title}
            </Heading>
            {meta !== undefined && <span className="text-sm text-muted">{meta}</span>}
            {!alert && <IconButton icon="close" label={t("common.close")} onPress={onClose} />}
          </header>
          <div className="min-h-0 flex-auto overflow-y-auto px-6 py-5">{children}</div>
          {footer !== undefined && (
            <footer className="flex flex-wrap justify-end gap-2 border-t border-hairline bg-ground px-6 py-3">
              {footer}
            </footer>
          )}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
