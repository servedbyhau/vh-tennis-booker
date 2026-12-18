/**
 * What would cost a booking of the next start although everything is switched on: a machine
 * that books with no chosen account, machines that would book the same court and slot, and an
 * account with fewer bookings left in the month than its machine's slots, or whose quota was
 * not read again lately.
 */
import { useMemo } from "react";
import { useCustomers, useSettings } from "./api/queries";
import type { Customer, Settings } from "./api/types";
import { accountOn, enabledMachines, type Machine, useMachines } from "./machines";
import { leftOf, useBookingMonth } from "./quota";
import { useNow } from "./useNow";

/** A court and slot that several machines would book: one gets it at most. */
export interface Clash {
  court: string;
  slot: string;
  /** The machines' places, the first one first. */
  places: number[];
}

/**
 * Return the machines that book with whichever account their app has logged in: logged out,
 * they book nothing. None while no customer has an account, as before there were customers.
 */
export function withoutAccount(
  machines: readonly Machine[],
  customers: readonly Customer[],
): Machine[] {
  if (customers.every((customer) => customer.accounts.length === 0)) {
    return [];
  }
  return enabledMachines(machines).filter(
    ({ mumuIndex }) => mumuIndex !== null && accountOn(customers, mumuIndex) === null,
  );
}

/** Return the courts and slots that more than one machine would book. */
export function clashes(settings: Settings, machines: readonly Machine[]): Clash[] {
  const found = new Map<string, Clash>();
  for (const { place, entry } of machines) {
    const booking = entry === null ? undefined : [settings, ...settings.instances][entry];
    for (const slot of booking?.slots ?? []) {
      const court = booking?.court ?? "";
      const key = `${court} ${slot}`;
      const places = [...(found.get(key)?.places ?? []), place];
      found.set(key, { court, slot, places });
    }
  }
  return [...found.values()].filter(({ places }) => places.length > 1);
}

/** A machine whose account has fewer bookings left in the month than the slots it books. */
export interface Short {
  place: number;
  left: number;
  slots: number;
  /** The customer whose account it is. */
  customer: string;
}

/**
 * Return the machines whose account, by the last read of its quota for the sport they book in
 * `month`, has fewer bookings left than their slots: the app refuses the ones over.
 */
export function shortOfQuota(
  settings: Settings,
  machines: readonly Machine[],
  customers: readonly Customer[],
  month: string,
): Short[] {
  return enabledMachines(machines).flatMap(({ place, mumuIndex, entry }) => {
    const booking = entry === null ? undefined : [settings, ...settings.instances][entry];
    const attached = mumuIndex === null ? null : accountOn(customers, mumuIndex);
    const reading = attached?.account.quota.find(
      (read) => read.month === month && read.sport === booking?.sport,
    );
    if (booking === undefined || reading === undefined) {
      return [];
    }
    const left = leftOf(reading);
    const slots = booking.slots.length;
    return left < slots && attached !== null
      ? [{ place, left, slots, customer: attached.customer.id }]
      : [];
  });
}

/**
 * A machine's account read whole longer ago than this is out of date: the evening reads every
 * account each day (quota_command.py), so one day and a margin.
 */
export const STALE_READ_HOURS = 26;

/** A machine whose account's quota was not read again lately: what is left may be old. */
export interface StaleRead {
  place: number;
  /** The customer whose account it is. */
  customer: string;
  /** Since when it is known: the failed read after the last whole one, else that one. */
  since: string;
}

/**
 * Return the machines whose account's last read failed, or was read whole more than
 * `STALE_READ_HOURS` before `now`. One never read is not told: its quota is shown unread.
 */
export function staleReads(
  machines: readonly Machine[],
  customers: readonly Customer[],
  now: Date,
): StaleRead[] {
  return enabledMachines(machines).flatMap(({ place, mumuIndex }) => {
    const attached = mumuIndex === null ? null : accountOn(customers, mumuIndex);
    if (attached === null) {
      return [];
    }
    const readAt = attached.account.read_at ?? null;
    const old =
      readAt !== null && now.getTime() - new Date(readAt).getTime() > STALE_READ_HOURS * 3_600_000;
    const failedAt = attached.account.not_read_at ?? null;
    const since = failedAt !== null && readAt !== null ? readAt : (failedAt ?? readAt);
    return (failedAt !== null || old) && since !== null
      ? [{ place, customer: attached.customer.id, since }]
      : [];
  });
}

/** Read what to look at before the next start; nothing until it is known. */
export function useReadiness(): {
  accountless: Machine[];
  clashing: Clash[];
  short: Short[];
  stale: StaleRead[];
} {
  const now = useNow(60_000);
  const machines = useMachines();
  const customers = useCustomers().data;
  const settings = useSettings().data;
  const month = useBookingMonth();
  return useMemo(
    () => ({
      accountless: withoutAccount(machines, customers ?? []),
      clashing: settings === undefined ? [] : clashes(settings, machines),
      short:
        settings === undefined || month === undefined
          ? []
          : shortOfQuota(settings, machines, customers ?? [], month),
      stale: staleReads(machines, customers ?? [], now),
    }),
    [machines, customers, settings, month, now],
  );
}
