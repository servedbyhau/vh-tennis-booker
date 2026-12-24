import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button as AriaButton, Tooltip, TooltipTrigger } from "react-aria-components";
import { errorMessage } from "../../api/errors";
import { useMarkManySent } from "../../api/mutations";
import type { Ticket } from "../../api/types";
import { cn } from "../../cn";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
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
 * Whether the session's tickets went to their customer, as its words say: "Chưa gửi" in amber
 * while one is still to send, a press marking them all sent; "Đã gửi" in green once they are,
 * a press marking them not sent again. What a press does is in its tooltip.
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
          data-sent={sent}
          className={cn(styles.sentButton, sent && styles.isSent)}
          onPress={() =>
            mark.mutate(
              sent
                ? { codes: coming.map((ticket) => ticket.code), sent: false }
                : { codes: unsent.map((ticket) => ticket.code), sent: true },
            )
          }
        >
          {sent ? <Icon name="check" /> : <span aria-hidden="true" className={styles.dot} />}
          {t(sent ? "pages.tickets.session.sent" : "pages.tickets.session.unsent")}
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
 * The tickets of one session as a card: on top its time, court and whose it is, and while it
 * is to come whether it went to its customer; then each ticket by its hour (and whose, when
 * the session holds several accounts' tickets), a press opening its picture; the pictures'
 * copy while it is to come, and the rest in a menu: save the pictures, copy the details,
 * cancel the tickets still to come. A session played or passed is on grey.
 */
export function SessionCard(props: SessionCardProps) {
  const { session, withCustomer, today, selecting, ticked, onTick } = props;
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
  const court = f.court(first.court);
  const label = t("pages.tickets.row", { slot: f.slot(session.slot), court });
  const holder = (ticket: Ticket) =>
    ticket.account ?? ticket.customer ?? machineName(t, machines, ticket.device);
  const holders = new Set(tickets.map(holder));
  // One account's session names it once on top; several accounts' tickets each name theirs.
  const shared = holders.size === 1 ? holder(first) : null;
  const customer = withCustomer && first.account !== null ? first.customer : null;
  const who = [shared, customer].filter((part) => part !== null).join(" · ");
  const coming = tickets.filter((ticket) => toCome(ticket, today));
  const pictured = tickets.filter((ticket) => ticket.has_photo);
  const toCancel = tickets.filter((ticket) => cancellable(ticket));
  const copyPictures = t("pages.tickets.session.copyPhotos", { count: pictured.length });
  const only = pictured.length === 1 ? pictured[0] : undefined;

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
      className={cn(
        styles.session,
        coming.length === 0 && styles.over,
        ticked !== "none" && styles.picked,
      )}
    >
      {selecting && (
        <SessionPick
          label={t("pages.tickets.select.one", { row: label })}
          ticked={ticked}
          onToggle={onTick}
        />
      )}
      <div className={styles.sessionBody}>
        <div className={styles.sessionHead}>
          <span className={styles.time}>{f.slot(session.slot)}</span>
          <span className={styles.court}>{court}</span>
          {who !== "" && <span className={styles.who}>{who}</span>}
          {coming.length > 0 && <SentButton coming={coming} />}
        </div>
        <div className={styles.sessionFoot}>
          <ul aria-label={t("pages.tickets.session.tickets")} className={styles.tickets}>
            {tickets.map((ticket) => (
              <li key={ticket.code}>
                <button type="button" className={styles.ticket} onClick={() => onOpen(ticket.code)}>
                  {ticket.has_photo && <Icon name="picture" />}
                  <span className={styles.hour}>{f.slotStart(ticket.slot)}</span>
                  {shared === null && <span className={styles.holder}>{holder(ticket)}</span>}
                  {ticket.status !== "registered" && ticket.status !== "used" && (
                    <TicketStamp ticket={ticket} />
                  )}
                </button>
              </li>
            ))}
          </ul>
          <span className={styles.sessionActions}>
            {coming.length > 0 && pictured.length > 0 && (
              <Button size="small" isDisabled={copy.copying} onPress={() => copy.pictures(tickets)}>
                <Icon name="copy" />
                {copyPictures}
              </Button>
            )}
            <Menu label={t("pages.tickets.session.more")} actions={actions} />
          </span>
        </div>
        <p role="status" className={styles.sessionNotice}>
          {copy.notice}
        </p>
      </div>
    </article>
  );
}
