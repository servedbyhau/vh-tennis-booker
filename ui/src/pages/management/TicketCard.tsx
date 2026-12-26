import { useTranslation } from "react-i18next";
import { Button as AriaButton, Tooltip, TooltipTrigger } from "react-aria-components";
import { errorMessage } from "../../api/errors";
import { useMarkManySent } from "../../api/mutations";
import type { Ticket } from "../../api/types";
import { cn } from "../../cn";
import { Icon } from "../../components/Icon";
import { IconButton } from "../../components/IconButton";
import { Menu, type MenuAction } from "../../components/Menu";
import { useMachines } from "../../machines";
import { photoFileName, photoUrl, toCome } from "../../tickets";
import { useFormat } from "../../useFormat";
import { machineName } from "../home/ticketText";
import { cancellable } from "./cancelling";
import { useTicketCopy } from "./ticketCopy";
import { TicketStamp } from "./TicketStamp";
import styles from "./TicketsPage.module.css";

/**
 * Whether the ticket went to its customer, as a check: an empty ring while it is still to
 * send, a press marking it sent; filled green once it is, a press marking it not sent again.
 * Its name says which; what a press does is in its tooltip.
 */
function SentButton({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation();
  const mark = useMarkManySent();
  const sent = ticket.sent_at !== null;
  return (
    <>
      <TooltipTrigger delay={400} closeDelay={0}>
        <AriaButton
          isDisabled={mark.isPending}
          aria-label={t(sent ? "pages.tickets.card.sent" : "pages.tickets.card.unsent")}
          className={cn(styles.sentButton, sent && styles.isSent)}
          onPress={() => mark.mutate({ codes: [ticket.code], sent: !sent })}
        >
          <Icon name="check" />
        </AriaButton>
        <Tooltip
          offset={6}
          className="max-w-[280px] rounded-control bg-ink px-2 py-1 text-xs font-medium text-on-ink shadow-md"
        >
          {t(sent ? "pages.tickets.card.markUnsent" : "pages.tickets.card.markSent")}
        </Tooltip>
      </TooltipTrigger>
      {mark.error !== null && (
        <span role="alert" className={styles.sentFailed}>
          {errorMessage(t, mark.error)}
        </span>
      )}
    </>
  );
}

interface TicketCardProps {
  ticket: Ticket;
  /** Whether to name its customer: several customers' tickets are listed. */
  withCustomer: boolean;
  /** Whether to name its sport: the month holds several. */
  withSport: boolean;
  today: string;
  /** Whether its box shows, to tick it with others ("Chọn nhiều"). */
  selecting: boolean;
  ticked: boolean;
  /** Tick it or untick it; `range` (Shift held) from the one ticked last. */
  onTick: (range: boolean) => void;
  onOpen: (code: string) => void;
  onCancel: (tickets: Ticket[]) => void;
  /** Whether a cancel goes on, which takes the machine meanwhile. */
  cancelling: boolean;
}

/**
 * A ticket that holds its slot as a card of one line: its hour on a block in the tone of its
 * state (amber while it is still to send, green once it went, grey once played or passed), its
 * court and whose it is, a press opening its picture; then while it is to come whether it went
 * to its customer and the copy of its picture, and the rest in a menu: save the picture, copy
 * the details, cancel it.
 */
export function TicketCard(props: TicketCardProps) {
  const { ticket, withCustomer, withSport, today, selecting, ticked, onTick } = props;
  const { onOpen, onCancel, cancelling } = props;
  const { t } = useTranslation();
  const f = useFormat();
  const machines = useMachines();
  const copy = useTicketCopy();
  const label = t("pages.tickets.row", { slot: f.slot(ticket.slot), court: f.court(ticket.court) });
  const court = withSport ? f.court(ticket.court) : f.courtLabel(ticket.court);
  const holder = ticket.account ?? ticket.customer ?? machineName(t, machines, ticket.device);
  const customer = withCustomer && ticket.account !== null ? ticket.customer : null;
  const who = customer === null ? holder : `${holder} · ${customer}`;
  const coming = toCome(ticket, today);
  const pictured = ticket.has_photo;
  const tone = !coming ? styles.over : ticket.sent_at !== null ? styles.done : styles.toDo;
  // A status besides plainly booked or played shows on the card.
  const stamped = ticket.status !== "registered" && ticket.status !== "used";

  const actions: MenuAction[] = [];
  if (!coming && pictured) {
    actions.push({
      label: t("pages.tickets.card.copyPhoto"),
      icon: "copy",
      onAction: () => copy.pictures([ticket]),
    });
  }
  if (pictured) {
    actions.push({
      label: t("pages.tickets.card.save"),
      icon: "save",
      href: photoUrl(ticket),
      download: photoFileName(ticket, f.court(ticket.court)),
    });
  }
  actions.push({
    label: t("pages.tickets.select.copy"),
    icon: "copy",
    onAction: () => copy.details([ticket]),
  });
  if (cancellable(ticket)) {
    actions.push({
      label: t("pages.tickets.select.cancel", { count: 1 }),
      icon: "cancel",
      danger: true,
      isDisabled: cancelling,
      onAction: () => onCancel([ticket]),
    });
  }

  return (
    <article aria-label={label} className={cn(styles.card, tone, ticked && styles.picked)}>
      {selecting && (
        <label className={styles.pick}>
          <input
            type="checkbox"
            aria-label={t("pages.tickets.select.one", { row: label })}
            checked={ticked}
            onChange={(event) => {
              const native = event.nativeEvent;
              onTick(native instanceof MouseEvent && native.shiftKey);
            }}
          />
        </label>
      )}
      <button type="button" className={styles.open} onClick={() => onOpen(ticket.code)}>
        <span className={styles.time}>{f.slot(ticket.slot)}</span>
        <span className={styles.court}>{court}</span>
        <span className={styles.who}>{who}</span>
        {stamped && <TicketStamp ticket={ticket} />}
      </button>
      <span className={styles.cardActions}>
        {coming && <SentButton ticket={ticket} />}
        {coming && pictured && (
          <IconButton
            icon="copy"
            label={t("pages.tickets.card.copyPhoto")}
            isDisabled={copy.copying}
            onPress={() => copy.pictures([ticket])}
          />
        )}
        <Menu label={t("pages.tickets.card.more")} actions={actions} />
      </span>
      <p role="status" className={styles.cardNotice}>
        {copy.notice}
      </p>
    </article>
  );
}
