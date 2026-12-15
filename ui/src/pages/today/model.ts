/**
 * What the Today page shows, put together once for its summary and its two tables: the machines
 * of the next 06:00 run with what stops each, and how the newest 06:00 run went on each.
 */
import { useOverview, useTickets } from "../../api/queries";
import type { RunSummary, Ticket } from "../../api/types";
import { type Blocker, blockersOf, sharedBlockers, stateOf, useBlockers } from "../../blockers";
import type { StatusTone } from "../../components/tone";
import { toSend } from "../../tickets";
import type { Machine } from "../../machines";
import { type Booking, type MachineFacts, useMachineFacts } from "../management/machineFacts";

/** A machine of the next run. */
export interface NextRow {
  facts: MachineFacts;
  blockers: Blocker[];
  /** Whether it books on the next day of play: its days leave that day out otherwise. */
  books: boolean;
  /** Its state: ready, to look at, stopped; `neutral` when it does not book that day. */
  tone: StatusTone;
}

/** Return the day of the week of `date` ("2026-10-16"), 0 Monday to 6 Sunday, as `days` count. */
export function weekday(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return (new Date(year ?? 0, (month ?? 1) - 1, day ?? 1).getDay() + 6) % 7;
}

/** Tell whether `booking` books for day of play `date`: no days given means every day. */
export function booksOn(booking: Booking | undefined, date: string): boolean {
  return (
    booking !== undefined && (booking.days.length === 0 || booking.days.includes(weekday(date)))
  );
}

/**
 * Read the next run: the machines switched on, each with its blockers and state, what stops the
 * whole PC, and how many of the machines that book that day will (a warning still books).
 */
export function useNextRun(): {
  rows: NextRow[] | undefined;
  shared: Blocker[];
  ready: number;
  total: number;
} {
  const overview = useOverview();
  const { blockers } = useBlockers();
  const facts = useMachineFacts();
  const shared = sharedBlockers(blockers);
  const stopsAll = shared.some(({ tone }) => tone === "danger");
  const playDate = overview.data?.schedule.next_play_date;
  const rows =
    facts === undefined || playDate === undefined
      ? undefined
      : facts
          .filter(({ machine }) => machine.enabled)
          .map((item): NextRow => {
            const own = blockersOf(blockers, item.machine.place);
            const books = booksOn(item.booking, playDate);
            let tone: StatusTone = stopsAll ? "danger" : stateOf(own).tone;
            if (!books) {
              tone = "neutral";
            }
            return { facts: item, blockers: own, books, tone };
          });
  const booking = rows?.filter(({ books }) => books) ?? [];
  return {
    rows,
    shared,
    ready: booking.filter(({ tone }) => tone !== "danger").length,
    total: booking.length,
  };
}

/** A machine's newest 06:00 run, with the tickets it booked. */
export interface MorningRow {
  machine: Machine;
  run: RunSummary;
  /** The tickets of its account for the run's day of play; `undefined` until they load. */
  tickets: Ticket[] | undefined;
}

/** Return the tickets machine `machine` holds for the day of play of `run`. */
function ticketsOf(tickets: readonly Ticket[], machine: Machine, run: RunSummary): Ticket[] {
  const device = run.device ?? machine.mumuIndex;
  return tickets.filter((ticket) => ticket.device === device && ticket.play_date === run.play_date);
}

/**
 * Read the newest 06:00 run on each machine, this morning's or the day's before: the day it ran,
 * the slots booked of those tried, and the tickets not yet sent to their customer.
 */
export function useMorning(): {
  rows: MorningRow[] | undefined;
  /** The day the run went ("2026-10-15"); `undefined` before any. */
  day: string | undefined;
  playDate: string | null;
  booked: number;
  total: number;
  unsent: number;
} {
  const facts = useMachineFacts();
  const tickets = useTickets();
  const runs = (facts ?? []).flatMap(({ machine, lastRun }) =>
    lastRun === undefined ? [] : [{ machine, run: lastRun }],
  );
  const day = runs
    .map(({ run }) => run.started_at.slice(0, 10))
    .sort()
    .at(-1);
  const rows =
    facts === undefined
      ? undefined
      : runs
          .filter(({ run }) => run.started_at.startsWith(day ?? "-"))
          .map(({ machine, run }) => ({
            machine,
            run,
            tickets: tickets.data && ticketsOf(tickets.data, machine, run),
          }));
  const shown = rows ?? [];
  return {
    rows,
    day,
    playDate: shown.find(({ run }) => run.play_date !== null)?.run.play_date ?? null,
    booked: shown.reduce((sum, { run }) => sum + run.booked, 0),
    total: shown.reduce((sum, { run }) => sum + run.total, 0),
    unsent: shown.reduce((sum, row) => sum + (row.tickets?.filter(toSend).length ?? 0), 0),
  };
}

/** Return a count's tone: all of it, some, none. */
export function countTone(done: number, total: number): StatusTone {
  if (done === total) {
    return "success";
  }
  return done === 0 ? "danger" : "warning";
}
