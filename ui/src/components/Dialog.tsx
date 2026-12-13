import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Dialog as AriaDialog, Heading, Modal, ModalOverlay } from "react-aria-components";
import styles from "./Dialog.module.css";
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
      className={styles.overlay}
    >
      <Modal className={[styles.modal, size === "wide" && styles.wide].filter(Boolean).join(" ")}>
        <AriaDialog role={role} className={styles.dialog}>
          <header className={styles.head}>
            <Heading slot="title" className={styles.title}>
              {title}
            </Heading>
            {meta !== undefined && <span className={styles.meta}>{meta}</span>}
            {!alert && <IconButton icon="close" label={t("common.close")} onPress={onClose} />}
          </header>
          <div className={styles.body}>{children}</div>
          {footer !== undefined && <footer className={styles.foot}>{footer}</footer>}
        </AriaDialog>
      </Modal>
    </ModalOverlay>
  );
}
