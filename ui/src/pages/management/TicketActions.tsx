import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorMessage } from "../../api/errors";
import { useHideTickets, useMarkManySent } from "../../api/mutations";
import type { Ticket } from "../../api/types";
import { Button } from "../../components/Button";
import { buttonVariants } from "../../components/buttonVariants";
import { Icon } from "../../components/Icon";
import {
  copyPictures,
  holdsSlot,
  photosUrl,
  photoUrl,
  ticketCustomer,
  ticketsText,
  toSend,
} from "../../tickets";
import { useFormat } from "../../useFormat";
import { cancellable } from "./cancelling";
import styles from "./TicketsTab.module.css";

/** How long it shows how a copy went. */
const NOTICE_MS = 2500;
/** How long it shows how to paste the pictures copied, a longer sentence. */
const PICTURES_NOTICE_MS = 8000;
/** A link that looks like a small button. */
const LINK = buttonVariants({ variant: "secondary", size: "small" });

interface TicketActionsProps {
  /** The tickets ticked, in the order the list shows them. */
  tickets: readonly Ticket[];
  /** Whether a cancel goes on, which takes the machine meanwhile. */
  cancelling: boolean;
  onCancel: (tickets: Ticket[]) => void;
  onClear: () => void;
}

/**
 * What can be done with the tickets ticked, on a bar at the foot of the list: copy their details
 * by customer or their codes, to paste where they are sent; save their pictures in one zip; mark
 * them sent or not; take the cancelled ones off the list; cancel those still to come in the app.
 * Each button says how many tickets it does.
 */
export function TicketActions({ tickets, cancelling, onCancel, onClear }: TicketActionsProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const mark = useMarkManySent();
  const hide = useHideTickets();
  const [notice, setNotice] = useState<{ text: string; ms: number } | null>(null);
  const [copying, setCopying] = useState(false);

  useEffect(() => {
    const timer = notice === null ? undefined : setTimeout(() => setNotice(null), notice.ms);
    return () => clearTimeout(timer);
  }, [notice]);

  function tell(text: string, ms = NOTICE_MS) {
    setNotice({ text, ms });
  }

  const customers = new Set(tickets.map(ticketCustomer)).size;
  const pictured = tickets.filter((ticket) => ticket.has_photo);
  const photos = pictured.map((ticket) => ticket.code);
  const unsent = tickets.filter(toSend).map((ticket) => ticket.code);
  const sent = tickets.filter((ticket) => ticket.sent_at !== null).map((ticket) => ticket.code);
  const gone = tickets.filter((ticket) => !holdsSlot(ticket)).map((ticket) => ticket.code);
  const toCancel = tickets.filter((ticket) => cancellable(ticket));
  const failed = mark.error ?? hide.error;

  function copy(text: string) {
    navigator.clipboard.writeText(text).then(
      () => tell(t("pages.tickets.select.copied", { count: tickets.length })),
      () => tell(t("pages.tickets.select.copyFailed")),
    );
  }

  /** Copy the pictures one after another, for Windows' clipboard history (Win+V). */
  function copyPhotos() {
    setCopying(true);
    tell(t("pages.tickets.select.copyingPhotos", { count: pictured.length }), 60_000);
    copyPictures(pictured.map(photoUrl))
      .then(
        () =>
          tell(
            t("pages.tickets.select.copiedPhotos", { count: pictured.length }),
            PICTURES_NOTICE_MS,
          ),
        () => tell(t("pages.tickets.select.copyFailed")),
      )
      .finally(() => setCopying(false));
  }

  function details(): string {
    return ticketsText(
      tickets,
      (ticket) =>
        t("pages.tickets.select.line", {
          day: f.date(ticket.play_date),
          slot: f.slot(ticket.slot),
          court: f.court(ticket.court),
          code: ticket.code,
        }),
      t("pages.tickets.unknown"),
    );
  }

  return (
    <div role="region" aria-label={t("pages.tickets.select.actions")} className={styles.actions}>
      <span className={styles.chosen}>
        {t("pages.tickets.select.count", { count: tickets.length, customers })}
      </span>
      <Button size="small" onPress={() => copy(details())}>
        <Icon name="copy" />
        {t("pages.tickets.select.copy")}
      </Button>
      <Button size="small" onPress={() => copy(tickets.map((ticket) => ticket.code).join("\n"))}>
        {t("pages.tickets.select.copyCodes")}
      </Button>
      {photos.length > 0 && (
        <Button size="small" isDisabled={copying} onPress={copyPhotos}>
          <Icon name="copy" />
          {t("pages.tickets.select.copyPhotos", { count: photos.length })}
        </Button>
      )}
      {photos.length > 0 && (
        <a href={photosUrl(photos)} download className={LINK}>
          <Icon name="save" />
          {t("pages.tickets.select.photos", { count: photos.length })}
        </a>
      )}
      {unsent.length > 0 ? (
        <Button
          size="small"
          isDisabled={mark.isPending}
          onPress={() => mark.mutate({ codes: unsent, sent: true })}
        >
          <Icon name="check" />
          {t("pages.tickets.select.markSent", { count: unsent.length })}
        </Button>
      ) : (
        sent.length > 0 && (
          <Button
            size="small"
            isDisabled={mark.isPending}
            onPress={() => mark.mutate({ codes: sent, sent: false })}
          >
            {t("pages.tickets.select.markUnsent", { count: sent.length })}
          </Button>
        )
      )}
      {gone.length > 0 && (
        <Button size="small" isDisabled={hide.isPending} onPress={() => hide.mutate(gone)}>
          <Icon name="remove" />
          {t("pages.tickets.select.remove", { count: gone.length })}
        </Button>
      )}
      {toCancel.length > 0 && (
        <Button
          size="small"
          variant="danger"
          isDisabled={cancelling}
          onPress={() => onCancel(toCancel)}
        >
          <Icon name="cancel" />
          {t("pages.tickets.select.cancel", { count: toCancel.length })}
        </Button>
      )}
      <span className={styles.clear}>
        <span className={styles.hint}>{t("pages.tickets.select.hint")}</span>
        <Button size="small" onPress={onClear}>
          {t("pages.tickets.select.clear")}
        </Button>
      </span>
      <p role="status" className={styles.notice}>
        {failed !== null ? errorMessage(t, failed) : notice?.text}
      </p>
    </div>
  );
}
