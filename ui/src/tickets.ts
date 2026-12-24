/**
 * What the tickets list shows: a month's tickets, in days. The backend gives every customer's
 * tickets of the month in one list; picking among them sends no request.
 */
import type { Ticket } from "./api/types";
import { slotStart } from "./format";

/** The tickets of one day of play, by slot and then by machine. */
export interface TicketDay {
  day: string;
  tickets: Ticket[];
}

/** The customer of a ticket whose holder is not known. */
export const UNKNOWN = "";

/** Return whose ticket it is, `UNKNOWN` while that is not known. */
export function ticketCustomer(ticket: Ticket): string {
  return ticket.customer ?? UNKNOWN;
}

/** Return the customers that have tickets by name, those not known last. */
export function ticketCustomers(tickets: readonly Ticket[]): string[] {
  return [...new Set(tickets.map(ticketCustomer))].sort((a, b) =>
    a === UNKNOWN || b === UNKNOWN ? b.length - a.length : a.localeCompare(b, "vi"),
  );
}

/** Return whether a ticket still holds its slot: any but a cancelled one. */
export function holdsSlot(ticket: Pick<Ticket, "status">): boolean {
  return ticket.status !== "cancelled";
}

/**
 * Return whether a ticket is still to come on `today` ("2026-10-15"): it holds its slot, its day
 * of play is not over, and it was neither used nor passed unused.
 */
export function toCome(ticket: Pick<Ticket, "status" | "play_date">, today: string): boolean {
  return (
    holdsSlot(ticket) && ticket.play_date >= today && !["used", "unused"].includes(ticket.status)
  );
}

/** Return whether a ticket is still to send to its customer: not sent, and still to come. */
export function toSend(
  ticket: Pick<Ticket, "status" | "play_date" | "sent_at">,
  today: string,
): boolean {
  return ticket.sent_at === null && toCome(ticket, today);
}

/** What a month's tickets are, each a filter of the list: those to come, played, cancelled. */
export type TicketKind = "upcoming" | "unsent" | "past" | "cancelled";

/** Return whether `ticket` is of `kind` on `today`. */
export function isKind(ticket: Ticket, kind: TicketKind, today: string): boolean {
  switch (kind) {
    case "upcoming":
      return toCome(ticket, today);
    case "unsent":
      return toSend(ticket, today);
    case "past":
      return holdsSlot(ticket) && !toCome(ticket, today);
    case "cancelled":
      return !holdsSlot(ticket);
  }
}

/** Group tickets by day of play, the first day first; within one, by slot. */
export function ticketDays(tickets: readonly Ticket[]): TicketDay[] {
  const days = new Map<string, Ticket[]>();
  for (const ticket of tickets) {
    days.set(ticket.play_date, [...(days.get(ticket.play_date) ?? []), ticket]);
  }
  return [...days]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([day, list]) => ({
      day,
      tickets: list.sort(
        (a, b) =>
          a.slot.localeCompare(b.slot) ||
          a.device - b.device ||
          // A slot booked again: the newer ticket first.
          b.code.localeCompare(a.code),
      ),
    }));
}

/**
 * Tickets played back to back: of one day, court and customer, each slot starting as the one
 * before ends. Its customer is sent them together.
 */
export interface TicketSession {
  /** Its tickets, by slot. */
  tickets: Ticket[];
  /** From the first slot's start to the last one's end, as the app writes a slot. */
  slot: string;
}

/** Return the end of a slot ("19:00" of "18:00 - 19:00"). */
export function slotEnd(slot: string): string {
  return slot.split("-").at(-1)?.trim() ?? slot;
}

/**
 * Group the tickets of one day that hold their slot into sessions, the earliest first: a
 * ticket goes on the session of its court and customer that ends as its slot starts.
 */
export function ticketSessions(tickets: readonly Ticket[]): TicketSession[] {
  const sessions: Ticket[][] = [];
  /** The session each court and customer has open, the next slot joining it. */
  const open = new Map<string, Ticket[]>();
  const held = tickets
    .filter(holdsSlot)
    .sort(
      (a, b) =>
        a.slot.localeCompare(b.slot) ||
        a.court.localeCompare(b.court) ||
        a.device - b.device ||
        b.code.localeCompare(a.code),
    );
  for (const ticket of held) {
    const key = `${ticket.court}\u0000${ticketCustomer(ticket)}`;
    const last = open.get(key);
    const before = last?.at(-1);
    if (
      last !== undefined &&
      before !== undefined &&
      slotEnd(before.slot) === slotStart(ticket.slot)
    ) {
      last.push(ticket);
    } else {
      const session = [ticket];
      sessions.push(session);
      open.set(key, session);
    }
  }
  return sessions.map((list) => ({
    tickets: list,
    slot: `${slotStart(list[0]?.slot ?? "")} - ${slotEnd(list.at(-1)?.slot ?? "")}`,
  }));
}

/** Return where a ticket's picture is; `seen_at` makes a picture taken again load again. */
export function photoUrl(ticket: Pick<Ticket, "code" | "seen_at">): string {
  return `/api/tickets/${ticket.code}/photo?seen=${encodeURIComponent(ticket.seen_at)}`;
}

/** Copy the picture at `url`, to paste it where it is sent; throws when it cannot. */
export async function copyPicture(url: string): Promise<void> {
  const picture = fetch(new Request(new URL(url, window.location.href))).then((response) => {
    if (!response.ok) {
      throw new Error(`No picture at ${url}`);
    }
    return response.blob();
  });
  // Written at once, within the press, as the browser asks; the picture follows.
  const written = navigator.clipboard.write([new ClipboardItem({ "image/png": picture })]);
  await Promise.all([written, picture]);
}

/**
 * The pause between pictures copied one after another: Windows keeps each in its clipboard
 * history (Win+V) only when they do not come too close together.
 */
export const PICTURE_GAP_MS = 600;

/**
 * Copy the pictures at `urls` one after another, `gap` ms apart, the last first: with Windows'
 * clipboard history on (Win+V) each can then be pasted, listed in the order of `urls`, and the
 * first is the one a plain paste gives. Throws when one cannot be copied.
 */
export async function copyPictures(
  urls: readonly string[],
  gap: number = PICTURE_GAP_MS,
): Promise<void> {
  for (const [index, url] of [...urls].reverse().entries()) {
    if (index > 0) {
      await new Promise((resolve) => setTimeout(resolve, gap));
    }
    await copyPicture(url);
  }
}

/** Characters Windows allows in no file name. */
const NOT_IN_FILE_NAMES = /[\\/:*?"<>|]/g;

/**
 * Name the file a ticket's picture is saved as, `court` as the list shows it: the day first, so
 * saved tickets sort by day ("2026-10-16 18h00-19h00 Tennis S6 1234567.png").
 */
export function photoFileName(
  ticket: Pick<Ticket, "code" | "play_date" | "slot">,
  court: string,
): string {
  const slot = ticket.slot.replaceAll(" ", "").replaceAll(":", "h");
  const name = [ticket.play_date, slot, court, ticket.code].join(" ");
  return `${name.replace(NOT_IN_FILE_NAMES, "")}.png`;
}

/** Return where the pictures of tickets `codes` come from in one zip, those that have one. */
export function photosUrl(codes: readonly string[]): string {
  const query = new URLSearchParams(codes.map((code) => ["code", code]));
  return `/api/tickets/photos?${query.toString()}`;
}

/**
 * Return the tickets as text to paste where they are sent: under each customer's name, in the
 * order the list shows them, a ticket a line (`line` writes it); those of no known customer under
 * `unknown`.
 */
export function ticketsText(
  tickets: readonly Ticket[],
  line: (ticket: Ticket) => string,
  unknown: string,
): string {
  const customers = new Map<string, string[]>();
  for (const ticket of tickets) {
    const name = ticketCustomer(ticket) || unknown;
    customers.set(name, [...(customers.get(name) ?? []), line(ticket)]);
  }
  return [...customers].map(([name, lines]) => [name, ...lines].join("\n")).join("\n\n");
}
