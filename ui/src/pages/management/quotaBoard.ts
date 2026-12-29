/**
 * What the Quota page shows of a month: each customer's accounts, what each has left of the sport
 * chosen, and which of them machine 1 can read.
 */
import type { Customer, CustomerAccount, QuotaReading } from "../../api/types";
import { shownSubdivision } from "../../booking";
import { leftOf, lockOf, readingOf, sportKey } from "../../quota";

/** Which accounts show besides the customer and sport chosen. */
export type AccountFilter = "all" | "notFull" | "noMachine";

export const ACCOUNT_FILTERS: readonly AccountFilter[] = ["all", "notFull", "noMachine"];

/** An account, whose it is, and its read of the sport chosen in the month. */
export interface Entry {
  customer: Customer;
  account: CustomerAccount;
  /** The read of the sport chosen (`readingOf`); none while the month was not read. */
  reading: QuotaReading | undefined;
  /** Whether machine 1 can read it (`canRead`). */
  readable: boolean;
}

/**
 * Return the sports to choose from: those of the subdivisions the machines book in (`subdivisions`,
 * in the catalog's order), then any other read in `month`, each once.
 */
export function sportsOf(
  customers: readonly Customer[],
  month: string,
  subdivisions: readonly string[],
): string[] {
  const offered = subdivisions.flatMap((id) =>
    shownSubdivision(id, undefined).sports.map((sport) => sport.id),
  );
  const read = customers.flatMap((customer) =>
    customer.accounts.flatMap((account) =>
      account.quota.filter((reading) => reading.month === month).map(sportKey),
    ),
  );
  return [...new Set([...offered, ...read])];
}

/**
 * Return whether machine 1 can read the account: it has a saved login the app did not refuse,
 * and the sport chosen is not used up for good (reading again would change nothing).
 */
export function canRead(account: CustomerAccount, reading: QuotaReading | undefined): boolean {
  if (account.phone === null || (account.login_refused_at ?? null) !== null) {
    return false;
  }
  return reading === undefined || lockOf(reading) !== "usedUp";
}

/** Return every customer's accounts with their read of `sport` in `month`. */
export function entriesOf(
  customers: readonly Customer[],
  month: string,
  sport: string | undefined,
): Entry[] {
  return customers.flatMap((customer) =>
    customer.accounts.map((account) => {
      const reading = sport === undefined ? undefined : readingOf(account.quota, month, sport);
      return { customer, account, reading, readable: canRead(account, reading) };
    }),
  );
}

/** Return whether `entry` shows under `filter`: one not read yet is not full. */
export function shows(entry: Entry, filter: AccountFilter): boolean {
  if (filter === "notFull") {
    return entry.reading === undefined || leftOf(entry.reading) > 0;
  }
  if (filter === "noMachine") {
    return entry.account.device === null;
  }
  return true;
}
