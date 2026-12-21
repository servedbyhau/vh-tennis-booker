/**
 * What the Overview shows, put together once for its two tables: how the newest 06:00 run went
 * on each machine, and the machines of the next one with their state.
 */
import { useOverview } from "../../api/queries";
import type { RunSummary } from "../../api/types";
import { type Blocker, blockersOf, sharedBlockers, stateOf, useBlockers } from "../../blockers";
import type { StatusTone } from "../../components/tone";
import type { Machine } from "../../machines";
import { type Booking, type MachineFacts, useMachineFacts } from "../management/machineFacts";

/** A machine of the next run. */
export interface NextRow {
  facts: MachineFacts;
  /** What stops it or costs it a slot, the whole PC's first: told on hover only. */
  why: string;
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

/** Read the next run: the machines switched on, each with its state and why, what stops the PC. */
export function useNextRun(): { rows: NextRow[] | undefined; shared: Blocker[] } {
  const overview = useOverview();
  const { blockers } = useBlockers();
  const facts = useMachineFacts();
  const shared = sharedBlockers(blockers);
  const playDate = overview.data?.schedule.next_play_date;
  const rows =
    facts === undefined || playDate === undefined
      ? undefined
      : facts
          .filter(({ machine }) => machine.enabled)
          .map((item): NextRow => {
            const own = [...shared, ...blockersOf(blockers, item.machine.place)];
            const books = booksOn(item.booking, playDate);
            const tone: StatusTone = !books ? "neutral" : stateOf(own).tone;
            const why = own.map(({ text }) => text).join(" ");
            return { facts: item, why, books, tone };
          });
  return { rows, shared };
}

/** A machine's newest 06:00 run. */
export interface MorningRow {
  machine: Machine;
  run: RunSummary;
}

/**
 * Read the newest 06:00 run on each machine, this morning's or the day's before: when it
 * started (the first machine's) and the day it booked for.
 */
export function useMorning(): {
  rows: MorningRow[] | undefined;
  /** When the run started ("2026-10-15T06:00:00"); `undefined` before any. */
  start: string | undefined;
  playDate: string | null;
} {
  const facts = useMachineFacts();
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
      : runs.filter(({ run }) => run.started_at.startsWith(day ?? "-"));
  const shown = rows ?? [];
  return {
    rows,
    start: shown.map(({ run }) => run.started_at).sort()[0],
    playDate: shown.find(({ run }) => run.play_date !== null)?.run.play_date ?? null,
  };
}
