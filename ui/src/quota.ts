/**
 * What is left of the accounts' quota, as the runs read it on the Vinhomes app's history page
 * (quota.py): 8 bookings of a sport a month. Only the month the next booking is for counts.
 */
import type { TFunction } from "i18next";
import { useOverview } from "./api/queries";
import type { QuotaReading } from "./api/types";
import { isSport, MAX_SLOTS } from "./booking";
import type { IconName } from "./components/Icon";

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

/** Return the key a read's sport is chosen by: its sport, else the app's words for it. */
export function sportKey(reading: QuotaReading): string {
  return reading.sport ?? reading.utility;
}

/**
 * Return the read of the sport keyed `sport` in `month` among an account's reads. A read counts
 * every ticket of its month (quota.py, `read_quotas`, which reads the sports with a ticket), so a
 * sport the month's reads left out has none used: that is returned too, as of the month's last
 * read. `undefined` while the month was not read, or a read of it did not keep its sport.
 */
export function readingOf(
  quota: readonly QuotaReading[],
  month: string,
  sport: string,
): QuotaReading | undefined {
  const reads = quota.filter((reading) => reading.month === month);
  const own = reads.find((reading) => sportKey(reading) === sport);
  const last = reads.reduce<QuotaReading | undefined>(
    (newest, reading) =>
      newest === undefined || reading.read_at > newest.read_at ? reading : newest,
    undefined,
  );
  if (own !== undefined || last === undefined || reads.some((reading) => reading.sport === null)) {
    return own;
  }
  return {
    utility: sport,
    sport,
    month,
    used: 0,
    month_limit: last.month_limit,
    pending: 0,
    read_at: last.read_at,
  };
}

/**
 * Return the name of the sport read in the interface's language ("Pickleball"); the app's own
 * words ("Sân Pickleball") for a read that did not keep its sport.
 */
export function sportName(t: TFunction, sport: string | null | undefined, utility: string): string {
  return sport !== null && sport !== undefined && isSport(sport) ? t(`sports.${sport}`) : utility;
}

/**
 * An account is marked in amber once it has this few bookings left of a sport in the month: too
 * few for the two slots a machine books in a morning.
 */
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

/**
 * How a read is marked: "full", a red lock, with every booking used (for now or for good alike,
 * as neither can be booked with); "few", an amber warning, at `FEW_LEFT`.
 */
export type QuotaMark = "full" | "few";

/** The icon of each mark. */
export const MARK_ICONS: Record<QuotaMark, IconName> = { full: "lock", few: "warn" };

/** Return how a read is marked; `null` while more than `FEW_LEFT` are left. */
export function markOf(reading: QuotaReading): QuotaMark | null {
  if (lockOf(reading) !== null) {
    return "full";
  }
  return leftOf(reading) <= FEW_LEFT ? "few" : null;
}

/**
 * Return why a read is marked, for its tooltip and screen readers: full for now (a cancelled
 * ticket opens it again) or for good, or too few left for a morning; `null` without a mark.
 */
export function markWhy(t: TFunction, reading: QuotaReading): string | null {
  const lock = lockOf(reading);
  if (lock !== null) {
    const why = t(`pages.setup.account.${lock}Why`, {
      used: reading.used,
      limit: reading.month_limit,
      month: monthText(reading.month),
    });
    return `${t(`pages.setup.account.${lock}`)}: ${why}`;
  }
  return markOf(reading) === "few"
    ? t("quota.fewWhy", { count: leftOf(reading), slots: MAX_SLOTS })
    : null;
}

/** Read the month the next booking is for, once the overview has loaded. */
export function useBookingMonth(): string | undefined {
  const day = useOverview().data?.schedule.next_play_date;
  return day === undefined ? undefined : monthOf(day);
}
