import { useMutationState, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorMessage } from "../../api/errors";
import {
  CANCEL_TICKETS,
  useCancelTicket,
  useCancelTickets,
  useStopCancel,
} from "../../api/mutations";
import { queryKeys, useCancelState } from "../../api/queries";
import type { Ticket, TaskItem } from "../../api/types";
import { MORNING, STOPPED } from "./quotaRefresh";
import { localToday, slotStart } from "../../format";

/** The exit codes of `court-booker cancel` that have words of their own. */
const FAILURES = ["1", "2", "3", "4", "5"] as const;

/**
 * The reason of a ticket the Vinhomes app no longer lets cancel, a few hours before its slot: its
 * page shows no cancel button (`TOO_LATE` in src/court_booker/cancel.py). A cancel again cannot
 * help it.
 */
export const TOO_LATE = "The app no longer offers to cancel this ticket";

/** Tell whether the cancel of `item` failed for good, as too late. */
export function tooLate(item: TaskItem): boolean {
  return item.state === "failed" && item.reason === TOO_LATE;
}

/**
 * Tell whether `ticket` may still be cancelled: booked or being booked, and its slot not begun
 * (`now` is this PC's time). Only the day of play is listed until it is over.
 */
export function cancellable(ticket: Ticket, now: Date = new Date()): boolean {
  if (ticket.status !== "registered" && ticket.status !== "processing") {
    return false;
  }
  const today = localToday(now);
  if (ticket.play_date !== today) {
    return ticket.play_date > today;
  }
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return slotStart(ticket.slot) > time;
}

/** The cancel of `code`: asked, going on, or how it ended once started from here. */
export type CancelPhase =
  | { kind: "idle" }
  | { kind: "asking" }
  | { kind: "running" }
  | { kind: "done" }
  | { kind: "failed"; text: string };

/**
 * The cancel of the ticket shown (none while there is none) in the app: the question first, then
 * how it goes (about a minute, read every 2 s) and how it ended. Once over, the customers' quotas
 * are read again at once, the tickets when its words are put away or the dialog shuts: a cancelled
 * ticket leaves the list, and the dialog with it.
 */
export function useTicketCancel(ticket: Ticket | undefined) {
  const { t } = useTranslation();
  const cache = useQueryClient();
  const state = useCancelState();
  const start = useCancelTicket();
  const [asking, setAsking] = useState<string | null>(null);
  const code = ticket?.code;
  const mine = code !== undefined && state.data?.code === code ? state.data : undefined;
  const started = code !== undefined && start.data?.code === code;
  const ended = started && mine !== undefined && !mine.running;

  useEffect(() => {
    if (ended) {
      void cache.invalidateQueries({ queryKey: queryKeys.customers });
      void cache.invalidateQueries({ queryKey: queryKeys.overview });
      // Shut while its words show: the list is read again then.
      return () => void cache.invalidateQueries({ queryKey: queryKeys.tickets });
    }
    return undefined;
  }, [ended, cache]);

  let phase: CancelPhase = { kind: "idle" };
  if (start.isError && start.variables === code) {
    phase = { kind: "failed", text: errorMessage(t, start.error) };
  } else if (mine?.running === true || (start.isPending && start.variables === code)) {
    phase = { kind: "running" };
  } else if (ended) {
    const exit = String(mine.exit_code);
    const failure = mine.items.some(tooLate)
      ? "tooLate"
      : (FAILURES.find((known) => known === exit) ?? "other");
    phase =
      mine.exit_code === 0
        ? { kind: "done" }
        : { kind: "failed", text: t(`pages.tickets.cancel.failed.${failure}`) };
  } else if (asking !== null && asking === code) {
    phase = { kind: "asking" };
  }

  return {
    phase,
    ask: () => {
      start.reset();
      setAsking(code ?? null);
    },
    confirm: () => {
      setAsking(null);
      if (code !== undefined) {
        start.mutate(code);
      }
    },
    dismiss: () => {
      setAsking(null);
      start.reset();
    },
  };
}

/**
 * The cancel of several tickets in one go on their machine: start it, stop it after the ticket it
 * cancels, and how each ticket goes, read every 2 s while it runs. How they go shows while it
 * runs, and once over if it was started on this page; a cancel of one ticket (from its picture)
 * is not one of these.
 */
export function useCancelRun() {
  const { t } = useTranslation();
  const state = useCancelState();
  const start = useCancelTickets();
  const stop = useStopCancel();
  const startedHere =
    useMutationState({ filters: { mutationKey: CANCEL_TICKETS, status: "success" } }).length > 0;
  const task = state.data;
  const mine = task !== undefined && task.code === null;
  const running = (mine && task.running) || start.isPending;
  const items = mine && (task.running || startedHere) ? task.items : [];

  return {
    running,
    /** Whether a cancel of one ticket goes on, which takes the machine meanwhile. */
    busy: task?.running === true && !mine,
    items,
    error: start.isError ? errorMessage(t, start.error) : null,
    stopping: running && (stop.isPending || stop.isSuccess),
    /** Say how the ticket of `item` goes. */
    textOf(item: TaskItem): string {
      const state =
        item.state === "failed" && item.reason === STOPPED
          ? "stopped"
          : item.state === "failed" && item.reason === MORNING
            ? "morning"
            : tooLate(item)
              ? "tooLate"
              : item.state;
      return t(`pages.tickets.cancels.state.${state}`);
    },
    cancel(codes: string[]) {
      stop.reset();
      start.mutate(codes);
    },
    stop: () => stop.mutate(),
  };
}

/**
 * Read the tickets, the customers and the overview again each time the cancel of several going
 * on is done with a ticket, and once it is over: a cancelled one shows so, its quota given back.
 */
export function useCancelProgress() {
  const cache = useQueryClient();
  const task = useCancelState().data;
  const several = task !== undefined && task.code === null;
  const done = several ? task.items.filter((item) => item.state === "done").length : 0;
  const over = several && !task.running;

  useEffect(() => {
    if (done > 0 || over) {
      void cache.invalidateQueries({ queryKey: queryKeys.tickets });
      void cache.invalidateQueries({ queryKey: queryKeys.customers });
      void cache.invalidateQueries({ queryKey: queryKeys.overview });
    }
  }, [done, over, cache]);
}
