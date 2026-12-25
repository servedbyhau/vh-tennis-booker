import { useEffect, useRef } from "react";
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
import { photoFileName, photosUrl, photoUrl, type TicketSession, toCome } from "../../tickets";
import { useFormat } from "../../useFormat";
import { machineName } from "../home/ticketText";
import { cancellable } from "./cancelling";
import { useTicketCopy } from "./ticketCopy";
import { TicketStamp } from "./TicketStamp";
import styles from "./TicketsPage.module.css";

/** How much of a session is ticked. */
type Ticked = "none" | "some" | "all";

interface SessionPickProps {
  /** Its words for screen readers: "Chọn 18:00–20:00 · Tennis S10". */
  label: string;
  ticked: Ticked;
  /** Tick it or untick it; `range` (Shift held) from the one ticked last. */
  onToggle: (range: boolean) => void;
}

/** The box that ticks a whole session, at the start of its card. */
function SessionPick({ label, ticked, onToggle }: SessionPickProps) {
  const box = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (box.current !== null) {
      box.current.indeterminate = ticked === "some";
    }
  }, [ticked]);

  return (
    <label className={styles.pick}>
      <input
        ref={box}
        type="checkbox"
        aria-label={label}
        checked={ticked === "all"}
        onChange={(event) => {
          const native = event.nativeEvent;
          onToggle(native instanceof MouseEvent && native.shiftKey);
        }}
      />
    </label>
  );
}

interface SentButtonProps {
  /** The session's tickets still to come. */
  coming: readonly Ticket[];
}

/**
 * Whether the session's tickets went to their customer, as a check: an empty ring while one
 * is still to send, a press marking them all sent; filled green once they are, a press marking
 * them not sent again. Its name says which; what a press does is in its tooltip.
 */
function SentButton({ coming }: SentButtonProps) {
  const { t } = useTranslation();
  const mark = useMarkManySent();
  const unsent = coming.filter((ticket) => ticket.sent_at === null);
  const sent = unsent.length === 0;
  return (
    <>
      <TooltipTrigger delay={400} closeDelay={0}>
        <AriaButton
          isDisabled={mark.isPending}
          aria-label={t(sent ? "pages.tickets.session.sent" : "pages.tickets.session.unsent")}
          className={cn(styles.sentButton, sent && styles.isSent)}
          onPress={() =>
            mark.mutate(
              sent
                ? { codes: coming.map((ticket) => ticket.code), sent: false }
                : { codes: unsent.map((ticket) => ticket.code), sent: true },
            )
          }
        >
          <Icon name="check" />
        </AriaButton>
        <Tooltip
          offset={6}
          className="max-w-[280px] rounded-control bg-ink px-2 py-1 text-xs font-medium text-on-ink shadow-md"
        >
          {t(sent ? "pages.tickets.session.markUnsent" : "pages.tickets.session.markSent")}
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

interface SessionCardProps {
  session: TicketSession;
  /** Whether to name its customer: several customers' sessions are listed. */
  withCustomer: boolean;
  /** Whether to name its sport: the month holds several. */
  withSport: boolean;
  today: string;
  /** Whether its box shows, to tick it with others ("Chọn nhiều"). */
  selecting: boolean;
  ticked: Ticked;
  onTick: (range: boolean) => void;
  onOpen: (code: string) => void;
  onCancel: (tickets: Ticket[]) => void;
  /** Whether a cancel goes on, which takes the machine meanwhile. */
  cancelling: boolean;
}

/**
 * The tickets of one session as a card of one line: its time on a block in the tone of its
 * state (amber while one is still to send, green once all went, grey once played or passed),
 * its court and whose it is, a press opening its first ticket; then while it is to come
 * whether it went to its customer and the copy of its pictures, and the rest in a menu: save
 * the pictures, copy the details, cancel the tickets still to come.
 */
export function SessionCard(props: SessionCardProps) {
  const { session, withCustomer, withSport, today, selecting, ticked, onTick } = props;
  const { onOpen, onCancel, cancelling } = props;
  const { t } = useTranslation();
  const f = useFormat();
  const machines = useMachines();
  const copy = useTicketCopy();
  const { tickets } = session;
  const first = tickets[0];
  if (first === undefined) {
    return null;
  }
  const label = t("pages.tickets.row", { slot: f.slot(session.slot), court: f.court(first.court) });
  const court = withSport ? f.court(first.court) : f.courtLabel(first.court);
  const holder = (ticket: Ticket) =>
    ticket.account ?? ticket.customer ?? machineName(t, machines, ticket.device);
  const holders = [...new Set(tickets.map(holder))];
  const customer = withCustomer && first.account !== null ? first.customer : null;
  const who = [holders.join(", "), customer].filter((part) => part !== null).join(" · ");
  const coming = tickets.filter((ticket) => toCome(ticket, today));
  const pictured = tickets.filter((ticket) => ticket.has_photo);
  const toCancel = tickets.filter((ticket) => cancellable(ticket));
  const copyPictures = t("pages.tickets.session.copyPhotos", { count: pictured.length });
  const only = pictured.length === 1 ? pictured[0] : undefined;
  const tone =
    coming.length === 0
      ? styles.over
      : coming.every((ticket) => ticket.sent_at !== null)
        ? styles.done
        : styles.toDo;
  // A status besides plainly booked or played shows on the card, each once.
  const stamped = [
    ...new Map(
      tickets
        .filter((ticket) => ticket.status !== "registered" && ticket.status !== "used")
        .map((ticket) => [`${ticket.status} ${ticket.status_text}`, ticket]),
    ).values(),
  ];

  const actions: MenuAction[] = [];
  if (coming.length === 0 && pictured.length > 0) {
    actions.push({ label: copyPictures, icon: "copy", onAction: () => copy.pictures(tickets) });
  }
  if (pictured.length > 0) {
    actions.push({
      label: t("pages.tickets.session.save", { count: pictured.length }),
      icon: "save",
      ...(only === undefined
        ? { href: photosUrl(pictured.map((ticket) => ticket.code)), download: true }
        : { href: photoUrl(only), download: photoFileName(only, f.court(only.court)) }),
    });
  }
  actions.push({
    label: t("pages.tickets.select.copy"),
    icon: "copy",
    onAction: () => copy.details(tickets),
  });
  if (toCancel.length > 0) {
    actions.push({
      label: t("pages.tickets.select.cancel", { count: toCancel.length }),
      icon: "cancel",
      danger: true,
      isDisabled: cancelling,
      onAction: () => onCancel(toCancel),
    });
  }

  return (
    <article
      aria-label={label}
      className={cn(styles.session, tone, ticked !== "none" && styles.picked)}
    >
      {selecting && (
        <SessionPick
          label={t("pages.tickets.select.one", { row: label })}
          ticked={ticked}
          onToggle={onTick}
        />
      )}
      <button type="button" className={styles.open} onClick={() => onOpen(first.code)}>
        <span className={styles.time}>{f.slot(session.slot)}</span>
        <span className={styles.court}>{court}</span>
        {who !== "" && <span className={styles.who}>{who}</span>}
        {stamped.map((ticket) => (
          <TicketStamp key={ticket.code} ticket={ticket} />
        ))}
      </button>
      <span className={styles.sessionActions}>
        {coming.length > 0 && <SentButton coming={coming} />}
        {coming.length > 0 && pictured.length > 0 && (
          <IconButton
            icon="copy"
            label={copyPictures}
            isDisabled={copy.copying}
            onPress={() => copy.pictures(tickets)}
          />
        )}
        <Menu label={t("pages.tickets.session.more")} actions={actions} />
      </span>
      <p role="status" className={styles.sessionNotice}>
        {copy.notice}
      </p>
    </article>
  );
}
