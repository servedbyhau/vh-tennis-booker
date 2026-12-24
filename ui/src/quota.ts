/**
 * What is left of the accounts' quota, as the runs read it on the Vinhomes app's history page
 * (quota.py): 8 bookings of a sport a month. Only the month the next booking is for counts.
 */
import type { TFunction } from "i18next";
import { useOverview } from "./api/queries";
import type { CustomerAccount, QuotaReading } from "./api/types";
import { isSport } from "./booking";

/** Return "12/2026" from "2026-12". */
export function monthText(month: string): string {
  const [year, number] = month.split("-");
  return `${number}/${year}`;
}

/** Return "2026-11", the month of a day such as "2026-11-26". */
export function monthOf(day: string): string {
  return day.slice(0, 7);
}

/** Return the reads of `month`; none while it is not known. */
export function readingsOf(
  quota: readonly QuotaReading[],
  month: string | undefined,
): QuotaReading[] {
  return month === undefined ? [] : quota.filter((reading) => reading.month === month);
}

/**
 * Return the name of the sport read in the interface's language ("Pickleball"); the app's own
 * words ("Sân Pickleball") for a read that did not keep its sport.
 */
export function sportName(t: TFunction, sport: string | null | undefined, utility: string): string {
  return sport !== null && sport !== undefined && isSport(sport) ? t(`sports.${sport}`) : utility;
}

/** An account is marked once it has this few bookings left of a sport in the month, or none. */
export const FEW_LEFT = 1;

/** Return the bookings a read leaves in its month. */
export function leftOf(reading: QuotaReading): number {
  return Math.max(0, reading.month_limit - reading.used);
}

/**
 * How a month with every booking used is locked (quota.py, `lock_of`): "held" while one of its
 * tickets may still be cancelled (or that is not known), and it opens again if one is; "usedUp"
 * for good once none can. Either way no machine is given the account for that month.
 */
export type QuotaLock = "held" | "usedUp";

/** Return how a read locks its month; `null` while bookings are left. */
export function lockOf(reading: QuotaReading): QuotaLock | null {
  if (reading.used < reading.month_limit) {
    return null;
  }
  return reading.pending === 0 ? "usedUp" : "held";
}

/** Read the month the next booking is for, once the overview has loaded. */
export function useBookingMonth(): string | undefined {
  const day = useOverview().data?.schedule.next_play_date;
  return day === undefined ? undefined : monthOf(day);
}

/** Return the sports read in `month` for `accounts`, each once, in the order first met. */
export function sportsOf(accounts: readonly CustomerAccount[], month: string): string[] {
  const keys = accounts.flatMap((account) =>
    account.quota
      .filter((reading) => reading.month === month)
      .map((reading) => reading.sport ?? reading.utility),
  );
  return [...new Set(keys)];
}
