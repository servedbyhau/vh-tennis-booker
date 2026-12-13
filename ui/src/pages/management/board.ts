/** Days and the tickets to send soon, for the Today page and the tickets' week. */
import type { Ticket } from "../../api/types";
import { localToday } from "../../format";
import { toSend } from "../../tickets";

/** Return `day` ("2026-11-25") moved by `days`. */
export function addDays(day: string, days: number): string {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  const moved = new Date(year, month - 1, date + days);
  return localToday(moved);
}

/** Return the tickets of today and tomorrow not yet sent to their customer, soonest first. */
export function unsentSoon(tickets: readonly Ticket[], today: string): Ticket[] {
  const tomorrow = addDays(today, 1);
  return tickets
    .filter((ticket) => toSend(ticket) && ticket.play_date >= today && ticket.play_date <= tomorrow)
    .sort((a, b) => `${a.play_date} ${a.slot}`.localeCompare(`${b.play_date} ${b.slot}`));
}
