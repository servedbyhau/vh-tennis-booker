import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ToggleButton } from "react-aria-components";
import { useSearchParams } from "react-router";
import { useTickets } from "../../api/queries";
import type { Ticket } from "../../api/types";
import { findCourt } from "../../booking";
import { cn } from "../../cn";
import { buttonVariants } from "../../components/buttonVariants";
import { Checkbox } from "../../components/Checkbox";
import { EmptyState } from "../../components/EmptyState";
import { FilterSelect } from "../../components/FilterSelect";
import { Icon } from "../../components/Icon";
import { MonthPicker } from "../../components/MonthPicker";
import { PageHeader } from "../../components/PageHeader";
import { QueryView } from "../../components/QueryView";
import { localToday, relativeDay } from "../../format";
import { useMachines } from "../../machines";
import { thisMonth, useLatestMonth, useMonth } from "../../months";
import { sportName } from "../../quota";
import {
  holdsSlot,
  isKind,
  type TicketKind,
  type TicketSession,
  ticketCustomer,
  ticketCustomers,
  ticketDays,
  ticketSessions,
  UNKNOWN,
} from "../../tickets";
import { useFormat } from "../../useFormat";
import { machineName } from "../home/ticketText";
import { useCancelProgress, useCancelRun } from "./cancelling";
import { DayStrip } from "./DayStrip";
import { type TicketSelection, useTicketSelection } from "./selection";
import { SessionCard } from "./SessionCard";
import { TicketActions } from "./TicketActions";
import { TicketCancels } from "./TicketCancels";
import { TicketDialog } from "./TicketDialog";
import styles from "./TicketsPage.module.css";

/** The choice of every customer, sport or kind: no filter. */
const ALL = "\u0000all";

/** The kinds of tickets to choose among, in the order their list shows them. */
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
    <FilterSelect
      label={t("pages.tickets.customer")}
      items={items}
      selected={customer ?? ALL}
      onChange={(id) => onCustomer(id === ALL ? null : id)}
    />
  );
}

interface CancelledTicketsProps {
  tickets: readonly Ticket[];
  /** Whether they show at once: the day has nothing else to list. */
  alone: boolean;
  withCustomer: boolean;
  onOpen: (code: string) => void;
}

/**
 * A day's cancelled tickets, last and faded: one line counting them, a press listing them
 * under it, each opening its picture. Listed at once when the day has nothing else.
 */
function CancelledTickets({ tickets, alone, withCustomer, onOpen }: CancelledTicketsProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const machines = useMachines();
  const [opened, setOpened] = useState(false);
  const open = alone || opened;
  const count = t("pages.tickets.cancelledCount", { count: tickets.length });
  return (
    <div role="group" aria-label={t("pages.tickets.status.cancelled")} className={styles.cancelled}>
      {alone ? (
        <span className={styles.cancelledHead}>{count}</span>
      ) : (
        <button
          type="button"
          aria-expanded={opened}
          className={styles.cancelledHead}
          onClick={() => setOpened(!opened)}
        >
          <Icon name="forward" />
          {count}
        </button>
      )}
      {open && (
        <ul className={styles.cancelledRows}>
          {tickets.map((ticket) => {
            const who =
              ticket.account ?? ticket.customer ?? machineName(t, machines, ticket.device);
            const customer = withCustomer && ticket.account !== null ? ticket.customer : null;
            return (
              <li key={ticket.code}>
                <button
                  type="button"
                  className={styles.cancelledRow}
                  onClick={() => onOpen(ticket.code)}
                >
                  <span className={styles.cancelledSlot}>{f.slot(ticket.slot)}</span>{" "}
                  <span>{f.court(ticket.court)}</span>{" "}
                  <span>{customer === null ? who : `${who} · ${customer}`}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** A day of play as the list shows it: its sessions, then its cancelled tickets. */
interface ListedDay {
  day: string;
  sessions: TicketSession[];
  cancelled: Ticket[];
}

interface DayTicketsProps {
  listed: ListedDay;
  withCustomer: boolean;
  withSport: boolean;
  today: string;
  selecting: boolean;
  selection: TicketSelection;
  onOpen: (code: string) => void;
  onCancel: (tickets: Ticket[]) => void;
  cancelling: boolean;
}

/**
 * A day of play: its date over its sessions ("Hôm nay" and "Ngày mai" marked), then its
 * sessions, then its cancelled tickets.
 */
function DayTickets(props: DayTicketsProps) {
  const { listed, withCustomer, withSport, today, selecting, selection } = props;
  const { onOpen, onCancel, cancelling } = props;
  const { day, sessions, cancelled } = listed;
  const { t } = useTranslation();
  const f = useFormat();
  const near = relativeDay(day, today);
  return (
    <section aria-label={f.date(day)} className={styles.day}>
      <h3 className={cn(styles.date, day === today && styles.today, day < today && styles.past)}>
        {f.date(day)}{" "}
        {(near === "today" || near === "tomorrow") && (
          <span className={styles.near}>{t(`pages.tickets.near.${near}`)}</span>
        )}
      </h3>
      <div className={styles.sessions}>
        {sessions.map((session) => {
          const codes = session.tickets.map((ticket) => ticket.code);
          const count = codes.filter((code) => selection.has(code)).length;
          return (
            <SessionCard
              key={codes.join(" ")}
              session={session}
              withCustomer={withCustomer}
              withSport={withSport}
              today={today}
              selecting={selecting}
              ticked={count === 0 ? "none" : count === codes.length ? "all" : "some"}
              onTick={(range) => selection.toggle(codes, range)}
              onOpen={onOpen}
              onCancel={onCancel}
              cancelling={cancelling}
            />
          );
        })}
        {cancelled.length > 0 && (
          <CancelledTickets
            tickets={cancelled}
            alone={sessions.length === 0}
            withCustomer={withCustomer}
            onOpen={onOpen}
          />
        )}
      </div>
    </section>
  );
}

/** Tell whether `tickets` are of several sports, by their courts: their cards then name it. */
function severalSports(tickets: readonly Ticket[]): boolean {
  const sports = tickets.map((ticket) => findCourt(ticket.court)?.sport ?? ticket.sport ?? "");
  return new Set(sports).size > 1;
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
 * A month's tickets: the month on the left of one bar and on its right the filters (how many of
 * each kind, whose, which sport) and "Chọn nhiều", which puts a box on each session to do the
 * same to several at once; under it the month's days in a row, then its tickets day by day, of
 * the day chosen or of every day the filters keep, in sessions; the one opened over them. This
 * month shows the tickets to come at first, another every ticket.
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
  const days: ListedDay[] = ticketDays(kept).map((item) => ({
    day: item.day,
    sessions: ticketSessions(item.tickets),
    cancelled: item.tickets.filter((ticket) => !holdsSlot(ticket)),
  }));
  // In the order they show, for the dialog to move through.
  const shown = days.flatMap((item) => [
    ...item.sessions.flatMap((session) => session.tickets),
    ...item.cancelled,
  ]);
  // The sessions, each ticked as a whole.
  const groups = days.flatMap((item) =>
    item.sessions.map((session) => session.tickets.map((ticket) => ticket.code)),
  );
  const open = shown.findIndex((ticket) => ticket.code === openCode);
  const [cancelling, setCancelling] = useState<{ asked: Ticket[]; asking: boolean } | null>(null);
  const run = useCancelRun();
  useCancelProgress();
  // Shown by itself while a cancel of several runs, as after the page is opened again.
  const panel =
    cancelling ?? (run.running && run.items.length > 0 ? { asked: [], asking: false } : null);
  const selection = useTicketSelection(shown, groups, open < 0 && panel === null);
  const { selecting } = selection;
  const allCodes = groups.flat();
  const allPicked = allCodes.length > 0 && allCodes.every((code) => selection.has(code));
  const withCustomer = customers.length > 1 && chosen === null;
  const withSport = severalSports(tickets);
  const kinds = [
    { id: ALL, label: t("pages.tickets.kinds.all"), count: filtered.filter(holdsSlot).length },
    ...KINDS.map((item) => ({
      id: item,
      label: t(`pages.tickets.kinds.${item}`),
      count: counts.get(item) ?? 0,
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
        <span className={styles.filters}>
          <FilterSelect
            label={t("pages.tickets.kinds.label")}
            items={kinds}
            selected={kind ?? ALL}
            onChange={(id) => chooseKind(id === ALL ? null : (id as TicketKind))}
          />
          {customers.length > 1 && (
            <CustomerFilter customers={customers} customer={chosen} onCustomer={onCustomer} />
          )}
          {sports.length > 1 && (
            <FilterSelect
              label={t("pages.tickets.sport")}
              items={[
                { id: ALL, label: t("pages.tickets.allSports") },
                ...sports.map((choice) => ({ id: choice, label: sportName(t, choice, choice) })),
              ]}
              selected={chosenSport ?? ALL}
              onChange={(id) => setSport(id === ALL ? null : id)}
            />
          )}
          {groups.length > 0 && (
            <ToggleButton
              isSelected={selecting}
              onChange={(on) => (on ? selection.start() : selection.clear())}
              className={cn(
                buttonVariants({ variant: "quiet", size: "small" }),
                "selected:bg-highlight-soft selected:text-info-text",
              )}
            >
              <Icon name="tasks" />
              {t("pages.tickets.select.many")}
            </ToggleButton>
          )}
        </span>
      </div>
      <DayStrip month={month} tickets={filtered} day={day} onDay={chooseDay} today={today} />
      <div className={styles.body}>
        <div className={styles.scroll}>
          {selecting && groups.length > 0 && (
            <div className={styles.listHead}>
              <Checkbox
                isSelected={allPicked}
                isIndeterminate={!allPicked && selection.selected.length > 0}
                onChange={(all) => selection.set(allCodes, all)}
              >
                {t("pages.tickets.select.all")}
              </Checkbox>
            </div>
          )}
          {days.map((item) => (
            <DayTickets
              key={item.day}
              listed={item}
              withCustomer={withCustomer}
              withSport={withSport}
              today={today}
              selecting={selecting}
              selection={selection}
              onOpen={setOpenCode}
              onCancel={(asked) => setCancelling({ asked, asking: true })}
              cancelling={run.running || run.busy}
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
 * the quota reads last read them in the Vinhomes app: the month's days in a row, its tickets by
 * day of play, each opening its picture to send. The address keeps the customer chosen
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
