import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ToggleButton } from "react-aria-components";
import type { Ticket } from "../../api/types";
import { useMarkSent } from "../../api/mutations";
import { cn } from "../../cn";
import { Button } from "../../components/Button";
import { buttonVariants } from "../../components/buttonVariants";
import { Dialog } from "../../components/Dialog";
import { Icon } from "../../components/Icon";
import { IconButton } from "../../components/IconButton";
import { copyPicture, photoFileName, photoUrl } from "../../tickets";
import { useFormat } from "../../useFormat";
import { TicketCancel } from "./TicketCancel";
import { cancellable, useTicketCancel } from "./cancelling";
import { useTaskLock } from "../../taskTime";
import styles from "./TicketDialog.module.css";

/** How long it shows how a copy went. */
const NOTICE_MS = 2500;

interface TicketDialogProps {
  /** The tickets listed, in their order. */
  tickets: readonly Ticket[];
  /** Which of them shows. */
  place: number;
  onPlace: (place: number) => void;
  onClose: () => void;
}

/**
 * One ticket's picture over the page: its name and place in the list on top with the close
 * button, the picture between the arrows to the ones before and after it, and at the foot
 * what can be done with it, each in words: save, copy, mark sent to its customer, and cancel
 * it in the app while its slot is still to come. The arrow keys move between tickets too.
 */
export function TicketDialog({ tickets, place, onPlace, onClose }: TicketDialogProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const body = useRef<HTMLDivElement>(null);
  /** The ticket whose picture did not open. */
  const [failedCode, setFailedCode] = useState<string | null>(null);
  /** How the last copy went, shown for a moment. */
  const [copy, setCopy] = useState<"copied" | "copyFailed" | null>(null);
  const ticket = tickets[place];
  const cancel = useTicketCancel(ticket);
  // No cancel starts in the time before the morning booking (lock.py check_task_time).
  const lock = useTaskLock();
  const mark = useMarkSent();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "ArrowLeft" && place > 0) {
        onPlace(place - 1);
      } else if (event.key === "ArrowRight" && place < tickets.length - 1) {
        onPlace(place + 1);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [place, tickets.length, onPlace]);

  // When a move takes the control pressed away (the last ticket's arrow), the keys go on
  // working from the dialog itself.
  useEffect(() => {
    const dialog = body.current?.closest<HTMLElement>('[role="dialog"]');
    const active = document.activeElement;
    if (dialog && (!dialog.contains(active) || active?.matches(":disabled"))) {
      dialog.focus();
    }
  }, [place]);

  useEffect(() => {
    const timer = copy === null ? undefined : setTimeout(() => setCopy(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [copy]);

  if (ticket === undefined) {
    return null;
  }

  function onCopy(url: string) {
    setCopy(null);
    copyPicture(url).then(
      () => setCopy("copied"),
      () => setCopy("copyFailed"),
    );
  }

  const court = f.court(ticket.court);
  const name = t("pages.tickets.row", { slot: f.slot(ticket.slot), court });
  const failed = failedCode === ticket.code;
  const hasPicture = ticket.has_photo && !failed;
  const sent = ticket.sent_at !== null;
  return (
    <Dialog
      title={name}
      meta={
        tickets.length > 1
          ? t("pages.tickets.place", { place: place + 1, total: tickets.length })
          : undefined
      }
      size="wide"
      onClose={onClose}
      footer={
        <>
          {hasPicture && (
            <a
              href={photoUrl(ticket)}
              download={photoFileName(ticket, court)}
              className={buttonVariants({ variant: "secondary" })}
            >
              <Icon name="save" />
              {t("pages.tickets.save")}
            </a>
          )}
          {hasPicture && (
            <Button onPress={() => onCopy(photoUrl(ticket))}>
              <Icon name="copy" />
              {t("pages.tickets.copy")}
            </Button>
          )}
          <ToggleButton
            isSelected={sent}
            isDisabled={mark.isPending}
            onChange={(on) => mark.mutate({ code: ticket.code, sent: on })}
            className={cn(
              buttonVariants({ variant: "secondary" }),
              sent &&
                "border-success-border bg-success-bg font-semibold text-success-text hover:bg-success-bg",
            )}
          >
            <Icon name="check" />
            {t("pages.tickets.sent")}
          </ToggleButton>
          {cancellable(ticket) && (
            // A disabled button takes no pointer, so the words of why are on what holds it.
            <span title={lock ?? undefined}>
              <Button
                variant="danger"
                isDisabled={cancel.phase.kind === "running" || lock !== null}
                onPress={cancel.ask}
              >
                <Icon name="cancel" />
                {t("pages.tickets.cancel.button")}
              </Button>
            </span>
          )}
        </>
      }
    >
      <div ref={body} className={styles.body}>
        <IconButton
          icon="back"
          label={t("pages.tickets.previous")}
          isDisabled={place === 0}
          className={styles.arrow}
          onPress={() => onPlace(place - 1)}
        />
        {hasPicture ? (
          <img
            // An element per ticket: the last one's picture never shows while this one loads.
            key={ticket.code}
            src={photoUrl(ticket)}
            alt={t("pages.tickets.photo", { name })}
            className={styles.photo}
            onError={() => setFailedCode(ticket.code)}
          />
        ) : (
          <p className={styles.noPhoto}>
            <Icon name="picture" />
            {t(failed ? "pages.tickets.photoFailed" : "pages.tickets.photoNone")}
          </p>
        )}
        <IconButton
          icon="forward"
          label={t("pages.tickets.next")}
          isDisabled={place === tickets.length - 1}
          className={styles.arrow}
          onPress={() => onPlace(place + 1)}
        />
        <p role="status" className={styles.notice}>
          {copy !== null && t(`pages.tickets.${copy}`)}
        </p>
        <TicketCancel
          ticket={ticket}
          phase={cancel.phase}
          onConfirm={cancel.confirm}
          onDismiss={cancel.dismiss}
        />
      </div>
    </Dialog>
  );
}
