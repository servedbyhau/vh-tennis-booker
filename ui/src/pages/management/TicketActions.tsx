import { useTranslation } from "react-i18next";
import { errorMessage } from "../../api/errors";
import { useMarkManySent } from "../../api/mutations";
import type { Ticket } from "../../api/types";
import { Button } from "../../components/Button";
import { buttonVariants } from "../../components/buttonVariants";
import { Icon } from "../../components/Icon";
import { localToday } from "../../format";
import { photosUrl, ticketCustomer, toSend } from "../../tickets";
import { cancellable } from "./cancelling";
import { useTicketCopy } from "./ticketCopy";
import styles from "./TicketsPage.module.css";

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
 * them sent or not; cancel those still to come in the app. Each button says how many tickets it
 * does.
 */
export function TicketActions({ tickets, cancelling, onCancel, onClear }: TicketActionsProps) {
  const { t } = useTranslation();
  const mark = useMarkManySent();
  const copy = useTicketCopy();
  const customers = new Set(tickets.map(ticketCustomer)).size;
  const photos = tickets.filter((ticket) => ticket.has_photo).map((ticket) => ticket.code);
  const today = localToday();
  const unsent = tickets.filter((ticket) => toSend(ticket, today)).map((ticket) => ticket.code);
  const sent = tickets.filter((ticket) => ticket.sent_at !== null).map((ticket) => ticket.code);
  const toCancel = tickets.filter((ticket) => cancellable(ticket));
  const failed = mark.error;

  return (
    <div role="region" aria-label={t("pages.tickets.select.actions")} className={styles.actions}>
      <span className={styles.chosen}>
        {t("pages.tickets.select.count", { count: tickets.length, customers })}
      </span>
      <Button size="small" onPress={() => copy.details(tickets)}>
        <Icon name="copy" />
        {t("pages.tickets.select.copy")}
      </Button>
      <Button size="small" onPress={() => copy.codes(tickets)}>
        {t("pages.tickets.select.copyCodes")}
      </Button>
      {photos.length > 0 && (
        <Button size="small" isDisabled={copy.copying} onPress={() => copy.pictures(tickets)}>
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
      <span className={styles.clear} title={t("pages.tickets.select.hint")}>
        <Button size="small" variant="quiet" onPress={onClear}>
          {t("pages.tickets.select.clear")}
        </Button>
      </span>
      <p role="status" className={styles.notice}>
        {failed !== null ? errorMessage(t, failed) : copy.notice}
      </p>
    </div>
  );
}
