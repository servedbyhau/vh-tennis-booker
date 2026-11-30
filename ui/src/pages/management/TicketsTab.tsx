import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorMessage } from "../../api/errors";
import { useHideTicket, useMarkSent } from "../../api/mutations";
import { useTickets } from "../../api/queries";
import type { Ticket } from "../../api/types";
import { Icon } from "../../components/Icon";
import { PageTitle } from "../../components/PageTitle";
import { QueryView } from "../../components/QueryView";
import { localToday, relativeDay } from "../../format";
import { useMachines } from "../../machines";
import { sportName } from "../../quota";
import {
  holdsSlot,
  ticketCustomer,
  ticketCustomers,
  ticketDays,
  ticketGroups,
  ticketsToUse,
  UNKNOWN,
} from "../../tickets";
import { useFormat } from "../../useFormat";
import { holderText, machineName } from "../home/ticketText";
import { TicketDialog } from "./TicketDialog";
import { TicketQuota } from "./TicketQuota";
import { TicketStamp } from "./TicketStamp";
import { TicketWeek } from "./TicketWeek";
import styles from "./TicketsTab.module.css";
import { useManagement } from "./state";

interface CustomerFilterProps {
  /** The customers with tickets. */
  customers: readonly string[];
  /** The customer whose tickets show, `null` for every customer's. */
  customer: string | null;
  onCustomer: (customer: string | null) => void;
}

/** Whose tickets to list. */
function CustomerFilter({ customers, customer, onCustomer }: CustomerFilterProps) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t("pages.tickets.customer")} className={styles.group}>
      {[null, ...customers].map((choice) => (
        <button
          key={choice ?? "all"}
          type="button"
          aria-pressed={customer === choice}
          className={styles.chip}
          onClick={() => onCustomer(choice)}
        >
          {choice === null
            ? t("pages.tickets.all")
            : choice === UNKNOWN
              ? t("pages.tickets.unknown")
              : choice}
        </button>
      ))}
    </div>
  );
}

interface TicketRowProps {
  ticket: Ticket;
  onOpen: () => void;
  onRemove: () => void;
  removing: boolean;
}

/**
 * One ticket as a stub of paper, a press opening its picture: its slot large, its court, a mark
 * while it has a picture, its status unless it is the usual one. Past the perforation, whether it
 * was sent to its customer, which a press changes; a cancelled one, faded, is taken off the list
 * there instead.
 */
function TicketRow({ ticket, onOpen, onRemove, removing }: TicketRowProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const mark = useMarkSent();
  const row = t("pages.tickets.row", { slot: f.slot(ticket.slot), court: f.court(ticket.court) });
  const sent = ticket.sent_at !== null;
  const held = holdsSlot(ticket);
  const status =
    ticket.status === "other" ? ticket.status_text : t(`pages.tickets.status.${ticket.status}`);
  const classes = [styles.item, styles[ticket.status], held && !sent && styles.toSend];
  return (
    <li className={classes.filter(Boolean).join(" ")}>
      <button
        type="button"
        aria-label={ticket.status === "registered" ? row : `${row} · ${status}`}
        className={styles.open}
        onClick={onOpen}
      >
        <span className={styles.line}>
          <span className={styles.slot}>{f.slot(ticket.slot)}</span>
          <span className={styles.court}>{f.court(ticket.court)}</span>
          <span className={styles.marks}>{ticket.has_photo && <Icon name="picture" />}</span>
        </span>
        {ticket.status !== "registered" && <TicketStamp ticket={ticket} />}
      </button>
      <span className={styles.stub}>
        {held ? (
          <button
            type="button"
            aria-pressed={sent}
            aria-label={t("pages.tickets.sentFor", { row })}
            className={sent ? `${styles.sent} ${styles.isSent}` : styles.sent}
            disabled={mark.isPending}
            onClick={() => mark.mutate({ code: ticket.code, sent: !sent })}
          >
            <Icon name={sent ? "check" : "send"} />
            {t(sent ? "pages.tickets.sentButton" : "pages.tickets.unsentButton")}
          </button>
        ) : (
          <button
            type="button"
            aria-label={t("pages.tickets.removeFor", { row })}
            title={t("pages.tickets.removeHint")}
            className={styles.remove}
            disabled={removing}
            onClick={onRemove}
          >
            <Icon name="remove" />
            {t("pages.tickets.remove")}
          </button>
        )}
      </span>
    </li>
  );
}

interface AccountTicketsProps {
  /** One account's tickets of a day. */
  tickets: Ticket[];
  /** Whether to name its customer too: several customers' tickets are listed. */
  withCustomer: boolean;
  onOpen: (code: string) => void;
  onRemove: (code: string) => void;
  removing: string | null;
}

/** One account's tickets of a day on a card, headed by the account (the machine, while unknown). */
function AccountTickets({
  tickets,
  withCustomer,
  onOpen,
  onRemove,
  removing,
}: AccountTicketsProps) {
  const { t } = useTranslation();
  const machines = useMachines();
  const first = tickets[0];
  if (first === undefined) {
    return null;
  }
  const who = first.account ?? first.customer ?? machineName(t, machines, first.device);
  const customer = withCustomer && first.account !== null ? first.customer : null;
  return (
    <article aria-label={who} className={styles.card}>
      <header className={styles.cardHead} title={holderText(first) ?? undefined}>
        <Icon name="person" />
        <span className={styles.who}>{who}</span>
        {customer !== null && <span className={styles.customer}>{customer}</span>}
      </header>
      <ul className={styles.rows}>
        {tickets.map((ticket) => (
          <TicketRow
            key={ticket.code}
            ticket={ticket}
            onOpen={() => onOpen(ticket.code)}
            onRemove={() => onRemove(ticket.code)}
            removing={removing === ticket.code}
          />
        ))}
      </ul>
    </article>
  );
}

/** Return how many of `tickets` hold their slot and were not sent to their customer yet. */
function unsentOf(tickets: readonly Ticket[]): number {
  return tickets.filter((ticket) => holdsSlot(ticket) && ticket.sent_at === null).length;
}

/** The sports of `tickets`, as their utilities name them, each once. */
function ticketSports(tickets: readonly Ticket[]): string[] {
  return [...new Set(tickets.map((ticket) => ticket.sport ?? ""))].filter(Boolean);
}

interface DayHeadProps {
  day: string;
  tickets: readonly Ticket[];
}

/** A day of play: its name, "today" or "tomorrow" when it is, and what its tickets need. */
function DayHead({ day, tickets }: DayHeadProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const near = relativeDay(day, localToday());
  const held = tickets.filter(holdsSlot).length;
  const unsent = unsentOf(tickets);
  const cancelled = tickets.length - held;
  const counts = [
    t("pages.tickets.count", { count: held }),
    unsent > 0 && t("pages.tickets.unsentCount", { count: unsent }),
    cancelled > 0 && t("pages.tickets.cancelledCount", { count: cancelled }),
  ];
  return (
    <h3 className={styles.day}>
      <span className={styles.dayName}>{f.day(day)}</span>
      {(near === "today" || near === "tomorrow") && (
        <span className={styles.near}>{t(`pages.tickets.near.${near}`)}</span>
      )}
      <span className={styles.count}>{counts.filter(Boolean).join(" · ")}</span>
    </h3>
  );
}

interface ViewBarProps {
  week: boolean;
  onWeek: (week: boolean) => void;
  sports: readonly string[];
  sport: string | null;
  onSport: (sport: string | null) => void;
  unsentOnly: boolean;
  onUnsentOnly: (unsent: boolean) => void;
}

/** How the tickets show: of one sport or all, every one or those not sent; as a list or a week. */
function ViewBar(props: ViewBarProps) {
  const { week, onWeek, sports, sport, onSport, unsentOnly, onUnsentOnly } = props;
  const { t } = useTranslation();
  return (
    <>
      {sports.length > 1 && (
        <div role="group" aria-label={t("pages.tickets.sport")} className={styles.group}>
          {[null, ...sports].map((choice) => (
            <button
              key={choice ?? "all"}
              type="button"
              aria-pressed={sport === choice}
              className={styles.chip}
              onClick={() => onSport(choice)}
            >
              {choice === null ? t("pages.tickets.allSports") : sportName(t, choice, choice)}
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        aria-pressed={unsentOnly}
        className={styles.chip}
        onClick={() => onUnsentOnly(!unsentOnly)}
      >
        {t("pages.tickets.unsentOnly")}
      </button>
      <div
        role="group"
        aria-label={t("pages.tickets.view.label")}
        className={`${styles.group} ${styles.views}`}
      >
        {[false, true].map((choice) => (
          <button
            key={String(choice)}
            type="button"
            aria-pressed={week === choice}
            className={styles.chip}
            onClick={() => onWeek(choice)}
          >
            {t(choice ? "pages.tickets.view.week" : "pages.tickets.view.list")}
          </button>
        ))}
      </div>
    </>
  );
}

interface TicketListProps {
  /** The tickets of today and the days after, cancelled ones too. */
  tickets: Ticket[];
  customer: string | null;
  onCustomer: (customer: string | null) => void;
}

/**
 * The tickets of one customer or all: the choices on one bar, the accounts' quota under it, then
 * day by day each account's tickets on a card (or the week), and the one opened over them.
 */
function TicketList({ tickets, customer, onCustomer }: TicketListProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const [openCode, setOpenCode] = useState<string | null>(null);
  const [week, setWeek] = useState(false);
  const [sport, setSport] = useState<string | null>(null);
  const [unsentOnly, setUnsentOnly] = useState(false);
  const hide = useHideTicket();
  const customers = ticketCustomers(tickets);
  const sports = ticketSports(tickets);
  // A customer or sport chosen before their last ticket went: every one's.
  const chosen = customer !== null && customers.includes(customer) ? customer : null;
  const chosenSport = sport !== null && sports.includes(sport) ? sport : null;
  const mine = tickets.filter((ticket) => chosen === null || ticketCustomer(ticket) === chosen);
  const kept = mine.filter(
    (ticket) =>
      (chosenSport === null || ticket.sport === chosenSport) &&
      (!unsentOnly || (holdsSlot(ticket) && ticket.sent_at === null)),
  );
  const days = ticketDays(kept).map(({ day, tickets: list }) => ({
    day,
    tickets: list,
    groups: ticketGroups(list),
  }));
  // In the order they show, for the dialog to move through.
  const shown = days.flatMap((day) => day.groups.flatMap((group) => group.tickets));
  const open = shown.findIndex((ticket) => ticket.code === openCode);
  return (
    <>
      <div className={styles.bar}>
        {customers.length > 1 && (
          <CustomerFilter customers={customers} customer={chosen} onCustomer={onCustomer} />
        )}
        <ViewBar
          week={week}
          onWeek={setWeek}
          sports={sports}
          sport={chosenSport}
          onSport={setSport}
          unsentOnly={unsentOnly}
          onUnsentOnly={setUnsentOnly}
        />
      </div>
      <TicketQuota tickets={mine} customer={chosen === UNKNOWN ? null : chosen} />
      {hide.isError && (
        <p role="alert" className={styles.error}>
          {errorMessage(t, hide.error)}
        </p>
      )}
      <div className={styles.scroll}>
        {week ? (
          <TicketWeek tickets={shown} onOpen={setOpenCode} />
        ) : (
          <>
            {days.map(({ day, tickets: list, groups }) => (
              <section key={day} aria-label={f.day(day)}>
                <DayHead day={day} tickets={list} />
                <div className={styles.cards}>
                  {groups.map((group) => (
                    <AccountTickets
                      key={group.key}
                      tickets={group.tickets}
                      withCustomer={customers.length > 1 && chosen === null}
                      onOpen={setOpenCode}
                      onRemove={(code) => hide.mutate(code)}
                      removing={hide.isPending ? (hide.variables ?? null) : null}
                    />
                  ))}
                </div>
              </section>
            ))}
            {days.length === 0 && (
              <span className={styles.none}>{t("pages.tickets.noneKept")}</span>
            )}
          </>
        )}
      </div>
      {open >= 0 && (
        <TicketDialog
          tickets={shown}
          place={open}
          onPlace={(place) => setOpenCode(shown[place]?.code ?? null)}
          onClose={() => setOpenCode(null)}
        />
      )}
    </>
  );
}

/**
 * The tickets of every customer's accounts from today on, as the runs and the quota reads last
 * read them in the Vinhomes app: by day of play until that day is over, each account's on a card,
 * each ticket opening its picture to send. A ticket cancelled in the app shows cancelled, faded,
 * until taken off the list.
 */
export function TicketsTab() {
  const { t } = useTranslation();
  const { customer, onCustomer } = useManagement();
  const tickets = useTickets();
  const today = localToday();
  return (
    <section aria-label={t("pages.tickets.title")} className={styles.paper}>
      <PageTitle>{t("pages.tickets.title")}</PageTitle>
      <QueryView
        query={tickets}
        isEmpty={(list) => ticketsToUse(list, today).length === 0}
        empty={<span className={styles.none}>{t("pages.tickets.empty")}</span>}
      >
        {(list) => (
          <TicketList
            tickets={ticketsToUse(list, today)}
            customer={customer}
            onCustomer={onCustomer}
          />
        )}
      </QueryView>
    </section>
  );
}
