import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { useTickets } from "../../api/queries";
import type { Ticket } from "../../api/types";
import { Checkbox } from "../../components/Checkbox";
import { ChipGroup } from "../../components/ChipGroup";
import { EmptyState } from "../../components/EmptyState";
import { Icon } from "../../components/Icon";
import { MonthPicker } from "../../components/MonthPicker";
import { PageHeader } from "../../components/PageHeader";
import { QueryView } from "../../components/QueryView";
import { cn } from "../../cn";
import { localToday, relativeDay } from "../../format";
import { useMachines } from "../../machines";
import { thisMonth, useLatestMonth, useMonth } from "../../months";
import { sportName } from "../../quota";
import {
  holdsSlot,
  isKind,
  type TicketKind,
  ticketCustomer,
  ticketCustomers,
  ticketDays,
  toCome,
  toSend,
  UNKNOWN,
} from "../../tickets";
import { useFormat } from "../../useFormat";
import { machineName } from "../home/ticketText";
import { useCancelProgress, useCancelRun } from "./cancelling";
import { type TicketSelection, useTicketSelection } from "./selection";
import { TicketActions } from "./TicketActions";
import { TicketCalendar } from "./TicketCalendar";
import { TicketCancels } from "./TicketCancels";
import { TicketDialog } from "./TicketDialog";
import { TicketStamp } from "./TicketStamp";
import styles from "./TicketsPage.module.css";

/** The chip of every customer, sport or kind: no filter. */
const ALL = "\u0000all";

/** The kinds of tickets to choose among, in the order their chips show. */
const KINDS: readonly TicketKind[] = ["upcoming", "unsent", "past", "cancelled"];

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
  const items = [
    { id: ALL, label: t("pages.tickets.all") },
    ...customers.map((choice) => ({
      id: choice,
      label: choice === UNKNOWN ? t("pages.tickets.unknown") : choice,
    })),
  ];
  return (
    <ChipGroup
      label={t("pages.tickets.customer")}
      hideLabel
      items={items}
      selected={[customer ?? ALL]}
      onChange={([id = ALL]) => onCustomer(id === ALL ? null : id)}
    />
  );
}

interface TicketRowProps {
  ticket: Ticket;
  /** Whether to name its customer too: several customers' tickets are listed. */
  withCustomer: boolean;
  today: string;
  selected: boolean;
  /** Tick it or untick it; `range` (Shift held) from the one ticked last. */
  onSelect: (range: boolean) => void;
  onOpen: () => void;
}

/**
 * One ticket as a row, a press opening its picture (where it is marked sent): its slot, its
 * court and whose it is; its status only when it is not plainly booked or used; a dot while it
 * is still to send, a tick once sent while it is to come. A cancelled one is faded.
 */
function TicketRow(props: TicketRowProps) {
  const { ticket, withCustomer, today, selected, onSelect, onOpen } = props;
  const { t } = useTranslation();
  const f = useFormat();
  const machines = useMachines();
  const row = t("pages.tickets.row", { slot: f.slot(ticket.slot), court: f.court(ticket.court) });
  const who = ticket.account ?? ticket.customer ?? machineName(t, machines, ticket.device);
  const customer = withCustomer && ticket.account !== null ? ticket.customer : null;
  const unsent = toSend(ticket, today);
  // Sent matters while the ticket is to come; played as booked, it says nothing more.
  const sent = ticket.sent_at !== null && toCome(ticket, today);
  const plain = ticket.status === "registered" || ticket.status === "used";
  return (
    <li
      className={cn(
        styles.item,
        !holdsSlot(ticket) && styles.cancelled,
        selected && styles.selected,
      )}
    >
      <label className={styles.pick}>
        <input
          type="checkbox"
          aria-label={t("pages.tickets.select.one", { row })}
          checked={selected}
          onChange={(event) => {
            const native = event.nativeEvent;
            onSelect(native instanceof MouseEvent && native.shiftKey);
          }}
        />
      </label>
      {/* Named by its words as they show (WCAG 2.5.3), "chưa gửi" added for screen readers. */}
      <button type="button" className={styles.open} onClick={onOpen}>
        <span className={styles.slot}>{f.slot(ticket.slot)}</span>{" "}
        <span className={styles.court}>{f.court(ticket.court)}</span>{" "}
        <span className={styles.who}>{customer === null ? who : `${who} · ${customer}`}</span>
        <span className={styles.marks}>
          {!plain && <TicketStamp ticket={ticket} />}
          {unsent && <span className={styles.unsent} title={t("pages.tickets.unsentTitle")} />}
          {sent && (
            <span className={styles.sent} title={t("pages.tickets.sent")}>
              <Icon name="check" />
            </span>
          )}
        </span>
        {unsent && <span className="sr-only">, {t("pages.tickets.unsent")}</span>}
        {sent && <span className="sr-only">, {t("pages.tickets.sentMark")}</span>}
      </button>
    </li>
  );
}

interface DayTicketsProps {
  day: string;
  tickets: readonly Ticket[];
  withCustomer: boolean;
  today: string;
  selection: TicketSelection;
  onOpen: (code: string) => void;
}

/** A day of play: its name, "today" or "tomorrow" when it is, its counts, then its tickets. */
function DayTickets({ day, tickets, withCustomer, today, selection, onOpen }: DayTicketsProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const near = relativeDay(day, today);
  const held = tickets.filter(holdsSlot).length;
  const unsent = tickets.filter((ticket) => toSend(ticket, today)).length;
  const cancelled = tickets.length - held;
  const counts = [
    t("pages.tickets.count", { count: held }),
    unsent > 0 && t("pages.tickets.unsentCount", { count: unsent }),
    cancelled > 0 && t("pages.tickets.cancelledCount", { count: cancelled }),
  ];
  return (
    <section aria-label={f.date(day)} className={styles.dayPart}>
      <h3 className={styles.day}>
        <span className={styles.dayName}>{f.date(day)}</span>
        {(near === "today" || near === "tomorrow") && (
          <span className={styles.near}>{t(`pages.tickets.near.${near}`)}</span>
        )}
        <span className={styles.count}>{counts.filter(Boolean).join(" · ")}</span>
      </h3>
      <ul className={styles.rows}>
        {/* The cancelled ones after those that hold their slot. */}
        {[...tickets]
          .sort((a, b) => Number(!holdsSlot(a)) - Number(!holdsSlot(b)))
          .map((ticket) => (
            <TicketRow
              key={ticket.code}
              ticket={ticket}
              withCustomer={withCustomer}
              today={today}
              selected={selection.has(ticket.code)}
              onSelect={(range) => selection.toggle(ticket.code, range)}
              onOpen={() => onOpen(ticket.code)}
            />
          ))}
      </ul>
    </section>
  );
}

/** The sports of `tickets`, as their utilities name them, each once. */
function ticketSports(tickets: readonly Ticket[]): string[] {
  return [...new Set(tickets.map((ticket) => ticket.sport ?? ""))].filter(Boolean);
}

interface TicketMonthProps {
  month: string;
  onMonth: (month: string) => void;
  /** The tickets played in the month, cancelled ones too. */
  tickets: Ticket[];
  customer: string | null;
  onCustomer: (customer: string | null) => void;
}

/**
 * A month's tickets: the month and its filters on one bar (how many of each kind, whose, which
 * sport), then the month as a calendar beside its tickets day by day, of the day chosen on it
 * or of every day the filters keep; the one opened over them. This month shows the tickets to
 * come at first, another every ticket.
 */
function TicketMonth({ month, onMonth, tickets, customer, onCustomer }: TicketMonthProps) {
  const { t } = useTranslation();
  const today = localToday();
  const latest = useLatestMonth();
  const [openCode, setOpenCode] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [sport, setSport] = useState<string | null>(null);
  const customers = ticketCustomers(tickets);
  const sports = ticketSports(tickets);
  // A customer or sport chosen before their last ticket went: every one's.
  const chosen = customer !== null && customers.includes(customer) ? customer : null;
  const chosenSport = sport !== null && sports.includes(sport) ? sport : null;
  const filtered = tickets.filter(
    (ticket) =>
      (chosen === null || ticketCustomer(ticket) === chosen) &&
      (chosenSport === null || ticket.sport === chosenSport),
  );
  const counts = new Map(
    KINDS.map((kind) => [kind, filtered.filter((ticket) => isKind(ticket, kind, today)).length]),
  );
  const firstKind: TicketKind | null =
    month === thisMonth(today) && (counts.get("upcoming") ?? 0) > 0 ? "upcoming" : null;
  const [kindChosen, setKind] = useState<TicketKind | null | undefined>(undefined);
  const kind = kindChosen === undefined ? firstKind : kindChosen;
  const kept = filtered.filter(
    (ticket) =>
      (day === null || ticket.play_date === day) && (kind === null || isKind(ticket, kind, today)),
  );
  const days = ticketDays(kept);
  // In the order they show, for the dialog to move through.
  const shown = days.flatMap((item) =>
    [...item.tickets].sort((a, b) => Number(!holdsSlot(a)) - Number(!holdsSlot(b))),
  );
  const open = shown.findIndex((ticket) => ticket.code === openCode);
  const [cancelling, setCancelling] = useState<{ asked: Ticket[]; asking: boolean } | null>(null);
  const run = useCancelRun();
  useCancelProgress();
  // Shown by itself while a cancel of several runs, as after the page is opened again.
  const panel =
    cancelling ?? (run.running && run.items.length > 0 ? { asked: [], asking: false } : null);
  const selection = useTicketSelection(shown, open < 0 && panel === null);
  const allPicked = shown.length > 0 && selection.selected.length === shown.length;
  const withCustomer = customers.length > 1 && chosen === null;
  const kinds = [
    { id: ALL, label: t("pages.tickets.kinds.all", { count: filtered.filter(holdsSlot).length }) },
    ...KINDS.filter((item) => (counts.get(item) ?? 0) > 0 || item === kind).map((item) => ({
      id: item,
      label: t(`pages.tickets.kinds.${item}`, { count: counts.get(item) ?? 0 }),
    })),
  ];

  function chooseDay(next: string | null) {
    setDay(next);
    // A day shows each of its tickets.
    setKind(null);
  }

  function chooseKind(next: TicketKind | null) {
    setKind(next);
    // A kind shows its tickets of the whole month.
    setDay(null);
  }

  return (
    <>
      <div className={styles.bar}>
        <MonthPicker month={month} onMonth={onMonth} latest={latest} />
        <ChipGroup
          label={t("pages.tickets.kinds.label")}
          hideLabel
          items={kinds}
          selected={[kind ?? ALL]}
          onChange={([id = ALL]) => chooseKind(id === ALL ? null : (id as TicketKind))}
        />
        {customers.length > 1 && (
          <CustomerFilter customers={customers} customer={chosen} onCustomer={onCustomer} />
        )}
        {sports.length > 1 && (
          <ChipGroup
            label={t("pages.tickets.sport")}
            hideLabel
            items={[
              { id: ALL, label: t("pages.tickets.allSports") },
              ...sports.map((choice) => ({ id: choice, label: sportName(t, choice, choice) })),
            ]}
            selected={[chosenSport ?? ALL]}
            onChange={([id = ALL]) => setSport(id === ALL ? null : id)}
          />
        )}
      </div>
      <div className={styles.body}>
        <div className={styles.side}>
          <TicketCalendar
            month={month}
            tickets={filtered}
            day={day}
            onDay={chooseDay}
            today={today}
          />
        </div>
        <div className={cn(styles.scroll, selection.selected.length > 0 && styles.selecting)}>
          {shown.length > 0 && (
            <div className={styles.listHead}>
              <Checkbox
                isSelected={allPicked}
                isIndeterminate={!allPicked && selection.selected.length > 0}
                onChange={(all) =>
                  all
                    ? selection.set(
                        shown.map((ticket) => ticket.code),
                        true,
                      )
                    : selection.clear()
                }
              >
                {t("pages.tickets.select.all")}
              </Checkbox>
            </div>
          )}
          {days.map((item) => (
            <DayTickets
              key={item.day}
              day={item.day}
              tickets={item.tickets}
              withCustomer={withCustomer}
              today={today}
              selection={selection}
              onOpen={setOpenCode}
            />
          ))}
          {days.length === 0 && (
            <EmptyState
              title={t(tickets.length === 0 ? "pages.tickets.empty" : "pages.tickets.noneKept")}
              description={tickets.length === 0 ? t("pages.tickets.emptyHint") : undefined}
            />
          )}
        </div>
      </div>
      {selection.selected.length > 0 && (
        <TicketActions
          tickets={selection.selected}
          cancelling={run.running || run.busy}
          onCancel={(asked) => setCancelling({ asked, asking: true })}
          onClear={selection.clear}
        />
      )}
      {panel !== null && (
        <TicketCancels
          tickets={tickets}
          asked={panel.asked}
          asking={panel.asking}
          run={run}
          onStart={(codes) => {
            setCancelling({ asked: panel.asked, asking: false });
            run.cancel(codes);
          }}
          onClose={() => setCancelling(null)}
        />
      )}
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
 * The Tickets page: the tickets of every customer's accounts, a month at a time, as the runs and
 * the quota reads last read them in the Vinhomes app: the month as a calendar, its tickets by day
 * of play, each opening its picture to send. The address keeps the customer chosen
 * (`?customer=`, by name), so a customer's page links to their tickets. The data folder keeps the
 * tickets a year and their pictures through their month (`retention.py`).
 */
export function TicketsPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [month, setMonth] = useMonth();
  const tickets = useTickets(month);
  return (
    // The page fills the main area; the tickets scroll inside their panel.
    <div className="flex min-h-0 flex-auto flex-col gap-4">
      <PageHeader title={t("pages.tickets.title")} />
      <section aria-label={t("pages.tickets.title")} className={styles.paper}>
        <QueryView query={tickets}>
          {(list) => (
            // Another month starts with its own day, kind and sport.
            <TicketMonth
              key={month}
              month={month}
              onMonth={setMonth}
              tickets={list}
              customer={params.get("customer")}
              onCustomer={(customer) =>
                setParams(customer === null ? {} : { customer }, { replace: true })
              }
            />
          )}
        </QueryView>
      </section>
    </div>
  );
}
