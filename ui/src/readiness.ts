/**
 * What would cost a booking of the next start although everything is switched on: a machine
 * that books with no chosen account, or whose account's quota was not read again lately. How
 * the slots are spread over the machines and their accounts' quota is the user's to arrange:
 * two machines on one court and slot, or more slots than an account has left, fall back on
 * each other and are not told.
 */
import { useMemo } from "react";
import { useCustomers } from "./api/queries";
import type { Customer } from "./api/types";
import { accountOn, enabledMachines, type Machine, useMachines } from "./machines";
import { useNow } from "./useNow";

/**
 * Return the machines switched on with no account chosen: no real run books with them, as their
 * app may be logged in with another account. None while no customer has an account, as before
 * there were customers.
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
  stale: StaleRead[];
} {
  const now = useNow(60_000);
  const machines = useMachines();
  const customers = useCustomers().data;
  return useMemo(
    () => ({
      accountless: withoutAccount(machines, customers ?? []),
      stale: staleReads(machines, customers ?? [], now),
    }),
    [machines, customers, now],
  );
}
