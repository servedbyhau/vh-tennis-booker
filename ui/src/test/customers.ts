import type { Customer, CustomerAccount, QuotaReading } from "../api/types";

/** An account as GET /api/customers gives it, with made-up values. */
export function account(id: string, fields: Partial<CustomerAccount> = {}): CustomerAccount {
  return { id, label: "Căn A", phone: "0900000011", device: null, quota: [], ...fields };
}

/** A customer as GET /api/customers gives it, with made-up values. */
export function customer(id: string, fields: Partial<Customer> = {}): Customer {
  return { id, name: "Anh An", representative: "", contact: "", note: "", accounts: [], ...fields };
}

/** An account's quota of `sport` in `month`, `used` of 8, read at 06:03 on 15 October. */
export function quotaRead(sport: string, used: number, month = "2026-10"): QuotaReading {
  const utility = { tennis: "Sân Tennis", pickleball: "Sân Pickleball" }[sport] ?? sport;
  return {
    utility,
    sport,
    month,
    used,
    month_limit: 8,
    pending: null,
    read_at: "2026-10-15T06:03:10.000",
  };
}

/** The quota read before any: nothing going on. */
export const IDLE_QUOTA = {
  code: null,
  account_id: null,
  items: [],
  machine: null,
  running: false,
};

/** A quota read's state: accounts `keys`, each in its state, going on unless `exit` is given. */
export function quotaTask(items: [string, string, string?][], exit: number | null = null) {
  return {
    code: null,
    account_id: null,
    items: items.map(([key, state, reason]) => ({ key, state, reason: reason ?? null })),
    machine: 0,
    started_at: "2026-10-15T09:30:00",
    running: exit === null,
    exit_code: exit,
  };
}
