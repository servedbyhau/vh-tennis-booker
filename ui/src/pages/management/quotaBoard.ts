/**
 * What the Quota page shows of a month: each customer's accounts, what each has left of the sport
 * chosen, and which of them machine 1 can read.
 */
import type { Customer, CustomerAccount, QuotaReading } from "../../api/types";
import { leftOf, lockOf } from "../../quota";

/** Which accounts show besides the customer and sport chosen. */
export type AccountFilter = "all" | "notFull" | "noMachine";

export const ACCOUNT_FILTERS: readonly AccountFilter[] = ["all", "notFull", "noMachine"];

/** An account, whose it is, and its reads of the month. */
export interface Entry {
  customer: Customer;
  account: CustomerAccount;
  /** Every sport read in the month. */
  readings: QuotaReading[];
  /** The read of the sport chosen; none while that sport was not read in the month. */
  reading: QuotaReading | undefined;
  /** Whether machine 1 can read it (`canRead`). */
  readable: boolean;
}

/** Return the key a read's sport is chosen by: its sport, else the app's words for it. */
export function sportKey(reading: QuotaReading): string {
  return reading.sport ?? reading.utility;
}

/** Return the sports read in `month`, each once, in the order the customers' accounts read them. */
export function sportsOf(customers: readonly Customer[], month: string): string[] {
  const keys = customers.flatMap((customer) =>
    customer.accounts.flatMap((account) =>
      account.quota.filter((reading) => reading.month === month).map(sportKey),
    ),
  );
  return [...new Set(keys)];
}

/**
 * Return whether machine 1 can read the account: it has a saved login the app did not refuse,
 * and not every sport read in the month is used up for good (reading again would change nothing).
 */
export function canRead(account: CustomerAccount, readings: readonly QuotaReading[]): boolean {
  if (account.phone === null || (account.login_refused_at ?? null) !== null) {
    return false;
  }
  return readings.length === 0 || readings.some((reading) => lockOf(reading) !== "usedUp");
}

/** Return every customer's accounts with their reads of `month` and of `sport` in it. */
export function entriesOf(
  customers: readonly Customer[],
  month: string,
  sport: string | undefined,
): Entry[] {
  return customers.flatMap((customer) =>
    customer.accounts.map((account) => {
      const readings = account.quota.filter((reading) => reading.month === month);
      const reading = readings.find((item) => sportKey(item) === sport);
      return { customer, account, readings, reading, readable: canRead(account, readings) };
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
