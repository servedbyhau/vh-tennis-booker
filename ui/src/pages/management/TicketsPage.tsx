import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ToggleButton, Tooltip, TooltipTrigger } from "react-aria-components";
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
  ticketCustomer,
  ticketCustomers,
  ticketDays,
  UNKNOWN,
} from "../../tickets";
import { useFormat } from "../../useFormat";
import { machineName } from "../home/ticketText";
import { useCancelProgress, useCancelRun } from "./cancelling";
import { DayStrip } from "./DayStrip";
import { type TicketSelection, useTicketSelection } from "./selection";
import { TicketActions } from "./TicketActions";
import { TicketCancels } from "./TicketCancels";
import { TicketCard } from "./TicketCard";
import { TicketDialog } from "./TicketDialog";
import styles from "./TicketsPage.module.css";

/** The choice of every customer, sport or kind: no filter. */
const ALL = "\u0000all";

/** How many days the tickets to come list, today first, each even without tickets (06:00 books today + 2). */
const DAYS_AHEAD = 3;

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

/** A day of play as the list shows it: its tickets that hold their slot, then the cancelled. */
interface ListedDay {
  day: string;
  held: Ticket[];
  cancelled: Ticket[];
}

/** Return `count` days from `today` on, today first, as the backend writes them. */
function daysFrom(today: string, count: number): string[] {
  const [year = 0, month = 1, day = 1] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, step) =>
    localToday(new Date(year, month - 1, day + step)),
  );
}

interface DayTicketsProps {
  listed: ListedDay;
  /** The day after tomorrow, marked "Ngày kia". */
  dayAfter: string;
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
 * A day of play: its date over its tickets ("Hôm nay", "Ngày mai" and "Ngày kia" marked), a
 * card an hour, then its cancelled tickets; a line saying it has none when it is listed empty.
 */
function DayTickets(props: DayTicketsProps) {
  const { listed, dayAfter, withCustomer, withSport, today, selecting, selection } = props;
  const { onOpen, onCancel, cancelling } = props;
  const { day, held, cancelled } = listed;
  const { t } = useTranslation();
  const f = useFormat();
  const relative = relativeDay(day, today);
  const near =
    relative === "today" || relative === "tomorrow"
      ? relative
      : day === dayAfter
        ? "dayAfter"
        : null;
  return (
    <section aria-label={f.date(day)} className={styles.day}>
      <h3 className={cn(styles.date, day === today && styles.today, day < today && styles.past)}>
        {f.date(day)}{" "}
        {near !== null && <span className={styles.near}>{t(`pages.tickets.near.${near}`)}</span>}
      </h3>
      <div className={styles.cards}>
        {held.map((ticket) => (
          <TicketCard
            key={ticket.code}
            ticket={ticket}
            withCustomer={withCustomer}
            withSport={withSport}
            today={today}
            selecting={selecting}
            ticked={selection.has(ticket.code)}
            onTick={(range) => selection.toggle([ticket.code], range)}
            onOpen={onOpen}
            onCancel={onCancel}
            cancelling={cancelling}
          />
        ))}
        {cancelled.length > 0 && (
          <CancelledTickets
            tickets={cancelled}
            alone={held.length === 0}
            withCustomer={withCustomer}
            onOpen={onOpen}
          />
        )}
        {held.length === 0 && cancelled.length === 0 && (
          <p className={styles.noTickets}>{t("pages.tickets.noneThatDay")}</p>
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
 * A month's tickets: the month on the left of one bar and on its right the filters (which kind,
 * whose, which sport) and "Chọn nhiều" as an icon, which puts a box on each ticket to do the
 * same to several at once; under it the month's days in a row, then its tickets day by day, of
 * the day chosen or of every day the filters keep, a card an hour; the one opened over them.
 * This month shows the tickets to come at first, today and the two days after it each listed,
 * another month every ticket.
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
  const firstKind: TicketKind | null =
    month === thisMonth(today) && filtered.some((ticket) => isKind(ticket, "upcoming", today))
      ? "upcoming"
      : null;
  const [kindChosen, setKind] = useState<TicketKind | null | undefined>(undefined);
  const kind = kindChosen === undefined ? firstKind : kindChosen;
  const kept = filtered.filter(
    (ticket) =>
      (day === null || ticket.play_date === day) && (kind === null || isKind(ticket, kind, today)),
  );
  const ahead = daysFrom(today, DAYS_AHEAD);
  // The tickets to come list today and the two days after it, those of the month, each always.
  const always =
    kind === "upcoming" && day === null ? ahead.filter((date) => date.startsWith(month)) : [];
  const byDay = new Map(ticketDays(kept).map((item) => [item.day, item.tickets]));
  const days: ListedDay[] = [...new Set([...always, ...byDay.keys()])].sort().map((date) => {
    const list = byDay.get(date) ?? [];
    return {
      day: date,
      held: list.filter(holdsSlot),
      cancelled: list.filter((ticket) => !holdsSlot(ticket)),
    };
  });
  // In the order they show, for the dialog to move through.
  const shown = days.flatMap((item) => [...item.held, ...item.cancelled]);
  // The tickets that can be ticked, each on its own.
  const groups = days.flatMap((item) => item.held.map((ticket) => [ticket.code]));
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
    { id: ALL, label: t("pages.tickets.kinds.all") },
    ...KINDS.map((item) => ({ id: item, label: t(`pages.tickets.kinds.${item}`) })),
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
            <TooltipTrigger delay={400} closeDelay={0}>
              <ToggleButton
                aria-label={t("pages.tickets.select.many")}
                isSelected={selecting}
                onChange={(on) => (on ? selection.start() : selection.clear())}
                className={cn(
                  buttonVariants({ variant: "quiet", size: "small" }),
                  "w-9 px-0 selected:bg-highlight-soft selected:text-info-text",
                )}
              >
                <Icon name="tasks" />
              </ToggleButton>
              <Tooltip
                offset={6}
                className="rounded-control bg-ink px-2 py-1 text-xs font-medium text-on-ink shadow-md"
              >
                {t("pages.tickets.select.many")}
              </Tooltip>
            </TooltipTrigger>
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
              dayAfter={ahead[DAYS_AHEAD - 1] ?? ""}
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
