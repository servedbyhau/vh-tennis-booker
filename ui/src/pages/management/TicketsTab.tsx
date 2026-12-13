import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorMessage } from "../../api/errors";
import { useHideTicket } from "../../api/mutations";
import { useTickets } from "../../api/queries";
import type { Ticket } from "../../api/types";
import { Checkbox } from "../../components/Checkbox";
import { ChipGroup } from "../../components/ChipGroup";
import { EmptyState } from "../../components/EmptyState";
import { Icon } from "../../components/Icon";
import { PageTitle } from "../../components/PageTitle";
import { QueryView } from "../../components/QueryView";
import { SegmentedControl } from "../../components/SegmentedControl";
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
  toSend,
  UNKNOWN,
} from "../../tickets";
import { useFormat } from "../../useFormat";
import { holderText, machineName } from "../home/ticketText";
import { TicketDialog } from "./TicketDialog";
import { TicketStamp } from "./TicketStamp";
import { TicketWeek } from "./TicketWeek";
import styles from "./TicketsTab.module.css";
import { useManagement } from "./state";
import { type TicketSelection, useTicketSelection } from "./selection";
import { TicketActions } from "./TicketActions";
import { TicketCancels } from "./TicketCancels";
import { useCancelProgress, useCancelRun } from "./cancelling";

interface CustomerFilterProps {
  /** The customers with tickets. */
  customers: readonly string[];
  /** The customer whose tickets show, `null` for every customer's. */
  customer: string | null;
  onCustomer: (customer: string | null) => void;
}

/** The chip of every customer or every sport: no filter. */
const ALL = "\u0000all";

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
  selected: boolean;
  /** Tick it or untick it; `range` (Shift held) from the one ticked last. */
  onSelect: (range: boolean) => void;
  onOpen: () => void;
  onRemove: () => void;
  removing: boolean;
}

/**
 * One ticket as a stub of paper, a press opening its picture (where it is marked sent): its slot
 * large, its court, a mark while it has a picture, and its status as the app last showed it; a
 * yellow edge while it is still to send. A cancelled one, faded, is taken off the list past its
 * perforation.
 */
function TicketRow({ ticket, selected, onSelect, onOpen, onRemove, removing }: TicketRowProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const row = t("pages.tickets.row", { slot: f.slot(ticket.slot), court: f.court(ticket.court) });
  const held = holdsSlot(ticket);
  const unsent = toSend(ticket);
  const status =
    ticket.status === "other" ? ticket.status_text : t(`pages.tickets.status.${ticket.status}`);
  const label = [row, status, unsent && t("pages.tickets.unsent")];
  const classes = [
    styles.item,
    styles[ticket.status],
    unsent && styles.toSend,
    selected && styles.selected,
  ];
  return (
    <li className={classes.filter(Boolean).join(" ")}>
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
      <button
        type="button"
        aria-label={label.filter(Boolean).join(" · ")}
        className={styles.open}
        onClick={onOpen}
      >
        <span className={styles.line}>
          <span className={styles.slot}>{f.slot(ticket.slot)}</span>
          <span className={styles.court}>{f.court(ticket.court)}</span>
          <span className={styles.marks}>{ticket.has_photo && <Icon name="picture" />}</span>
        </span>
        <TicketStamp ticket={ticket} />
      </button>
      {!held && (
        <span className={styles.stub}>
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
        </span>
      )}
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
  selection: TicketSelection;
}

/** One account's tickets of a day on a card, headed by the account (the machine, while unknown). */
function AccountTickets({
  tickets,
  withCustomer,
  onOpen,
  onRemove,
  removing,
  selection,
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
            selected={selection.has(ticket.code)}
            onSelect={(range) => selection.toggle(ticket.code, range)}
            onOpen={() => onOpen(ticket.code)}
            onRemove={() => onRemove(ticket.code)}
            removing={removing === ticket.code}
          />
        ))}
      </ul>
    </article>
  );
}

/** Return how many of `tickets` are still to send to their customer. */
function unsentOf(tickets: readonly Ticket[]): number {
  return tickets.filter(toSend).length;
}

/** The sports of `tickets`, as their utilities name them, each once. */
function ticketSports(tickets: readonly Ticket[]): string[] {
  return [...new Set(tickets.map((ticket) => ticket.sport ?? ""))].filter(Boolean);
}

interface DayHeadProps {
  day: string;
  tickets: readonly Ticket[];
  selection: TicketSelection;
}

/** A day of play: its name, "today" or "tomorrow" when it is, and what its tickets need. */
function DayHead({ day, tickets, selection }: DayHeadProps) {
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
  const codes = tickets.map((ticket) => ticket.code);
  const all = codes.every((code) => selection.has(code));
  return (
    <h3 className={styles.day}>
      <input
        type="checkbox"
        className={styles.dayPick}
        aria-label={t("pages.tickets.select.day", { day: f.date(day) })}
        checked={all}
        onChange={() => selection.set(codes, !all)}
      />
      <span className={styles.dayName}>{f.date(day)}</span>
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
        <ChipGroup
          label={t("pages.tickets.sport")}
          hideLabel
          items={[
            { id: ALL, label: t("pages.tickets.allSports") },
            ...sports.map((choice) => ({ id: choice, label: sportName(t, choice, choice) })),
          ]}
          selected={[sport ?? ALL]}
          onChange={([id = ALL]) => onSport(id === ALL ? null : id)}
        />
      )}
      <ChipGroup
        label={t("pages.tickets.unsentOnly")}
        hideLabel
        selectionMode="multiple"
        items={[{ id: "unsent", label: t("pages.tickets.unsentOnly") }]}
        selected={unsentOnly ? ["unsent"] : []}
        onChange={(chosen) => onUnsentOnly(chosen.length > 0)}
      />
      <span className={styles.views}>
        <SegmentedControl
          label={t("pages.tickets.view.label")}
          segments={[
            { id: "list", label: t("pages.tickets.view.list") },
            { id: "week", label: t("pages.tickets.view.week") },
          ]}
          value={week ? "week" : "list"}
          onChange={(view) => onWeek(view === "week")}
        />
      </span>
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
 * The tickets of one customer or all: the choices on one bar, then day by day each account's
 * tickets on a card (or the week), and the one opened over them.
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
      (chosenSport === null || ticket.sport === chosenSport) && (!unsentOnly || toSend(ticket)),
  );
  const days = ticketDays(kept).map(({ day, tickets: list }) => ({
    day,
    tickets: list,
    groups: ticketGroups(list),
  }));
  // In the order they show, for the dialog to move through.
  const shown = days.flatMap((day) => day.groups.flatMap((group) => group.tickets));
  const open = shown.findIndex((ticket) => ticket.code === openCode);
  const [cancelling, setCancelling] = useState<{ asked: Ticket[]; asking: boolean } | null>(null);
  const run = useCancelRun();
  useCancelProgress();
  // Shown by itself while a cancel of several runs, as after the page is opened again.
  const panel =
    cancelling ?? (run.running && run.items.length > 0 ? { asked: [], asking: false } : null);
  const selection = useTicketSelection(shown, open < 0 && panel === null);
  const allPicked = shown.length > 0 && selection.selected.length === shown.length;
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
        {!week && shown.length > 0 && (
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
        )}
      </div>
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
              <section key={day} aria-label={f.date(day)}>
                <DayHead day={day} tickets={list} selection={selection} />
                <div className={styles.cards}>
                  {groups.map((group) => (
                    <AccountTickets
                      key={group.key}
                      tickets={group.tickets}
                      withCustomer={customers.length > 1 && chosen === null}
                      onOpen={setOpenCode}
                      onRemove={(code) => hide.mutate(code)}
                      removing={hide.isPending ? (hide.variables ?? null) : null}
                      selection={selection}
                    />
                  ))}
                </div>
              </section>
            ))}
            {days.length === 0 && <EmptyState title={t("pages.tickets.noneKept")} />}
          </>
        )}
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
        empty={
          <EmptyState
            icon="ticket"
            title={t("pages.tickets.empty")}
            description={t("pages.tickets.emptyHint")}
          />
        }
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
