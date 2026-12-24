import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { useCustomers, useMonthTickets } from "../../api/queries";
import type {
  Customer,
  CustomerAccount,
  MonthTicket,
  QuotaReading,
  TicketChange,
} from "../../api/types";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { IconButton } from "../../components/IconButton";
import { PageTitle } from "../../components/PageTitle";
import { QueryView } from "../../components/QueryView";
import { EmptyState } from "../../components/EmptyState";
import { paths } from "../../paths";
import { FEW_LEFT, leftOf, lockOf, sportName, useBookingMonth } from "../../quota";
import { useFormat } from "../../useFormat";
import styles from "./Board.module.css";
import layout from "./CustomersTab.module.css";
import { CustomerList } from "./CustomerList";
import { customerFound } from "./customerSearch";
import { QuotaBatch } from "./QuotaBatch";
import { useQuotaProgress, useQuotaRun } from "./quotaRefresh";
import own from "./QuotaTab.module.css";
import { ChipGroup } from "../../components/ChipGroup";
import { useManagement } from "./state";

/** A sport's column: its key, the sport when known, else the app's words of its utility. */
interface Column {
  key: string;
  sport: string | null;
  utility: string;
}

/** Return the months the readings hold, the earliest first. */
function monthsOf(customers: readonly Customer[]): string[] {
  const months = customers.flatMap((customer) =>
    customer.accounts.flatMap((account) => account.quota.map((reading) => reading.month)),
  );
  return [...new Set(months)].sort();
}

/** Return the sports read in `month` for `accounts`, each once, in the order first met. */
function columnsOf(accounts: readonly CustomerAccount[], month: string): Column[] {
  const found = new Map<string, Column>();
  for (const account of accounts) {
    for (const reading of account.quota) {
      const key = reading.sport ?? reading.utility;
      if (reading.month === month && !found.has(key)) {
        found.set(key, { key, sport: reading.sport ?? null, utility: reading.utility });
      }
    }
  }
  return [...found.values()];
}

/** Return whether one of `customer`'s accounts has little or nothing left of a sport in `month`. */
function runningOut(customer: Customer, month: string): boolean {
  return customer.accounts.some((account) =>
    account.quota.some((reading) => reading.month === month && leftOf(reading) <= FEW_LEFT),
  );
}

/**
 * One cell: the bookings made of a sport out of its limit, and of them the ones that may still
 * be cancelled; once none is left, how the month is locked (held, or used up for good).
 */
function Used({ reading }: { reading: QuotaReading | undefined }) {
  const { t } = useTranslation();
  const f = useFormat();
  if (reading === undefined) {
    return <span className={styles.muted}>–</span>;
  }
  const used = Math.min(reading.used, reading.month_limit);
  const read = t("pages.quota.readAt", {
    time: f.time(reading.read_at),
    day: f.date(reading.read_at, "short"),
  });
  const pending =
    reading.pending === null || reading.pending === 0
      ? ""
      : ` · ${t("pages.quota.pending", { count: reading.pending })}`;
  const lock = lockOf(reading);
  if (lock !== null) {
    const why = t(`pages.setup.account.${lock}Why`, {
      used: reading.used,
      limit: reading.month_limit,
      month: `${reading.month.slice(5)}/${reading.month.slice(0, 4)}`,
    });
    return (
      <span className={`${styles.chip} ${own[lock]}`} title={`${why} · ${read}`}>
        <Icon name="lock" />
        {t(`pages.setup.account.${lock}`)}
        <span className="visually-hidden">
          {" "}
          ({why}. {read})
        </span>
      </span>
    );
  }
  return (
    <span className={styles.chip} title={`${read}${pending}`}>
      {t("pages.quota.used", { used, limit: reading.month_limit })}
    </span>
  );
}

/**
 * When the account's history page was last read whole, or, after it, a read that failed: then
 * its counts and tickets may be out of date.
 */
function ReadState({ account }: { account: CustomerAccount }) {
  const { t } = useTranslation();
  const f = useFormat();
  const failed = account.not_read_at ?? null;
  if (failed !== null) {
    const when = { time: f.time(failed), day: f.date(failed, "short") };
    const reason = account.not_read_reason ?? "";
    return (
      <span className={own.notRead} title={reason}>
        <Icon name="warn" />
        {t("pages.quota.notRead", when)}
        {reason !== "" && <span className="visually-hidden"> ({reason})</span>}
      </span>
    );
  }
  const read = account.read_at ?? null;
  if (read === null) {
    return null;
  }
  return (
    <span className={styles.muted}>
      {t("pages.quota.readWhole", { time: f.time(read), day: f.date(read, "short") })}
    </span>
  );
}

/** A ticket's status in the interface's words, the app's own for one not known here. */
function statusText(t: TFunction, status: TicketChange["status"], text: string): string {
  return status === "other" ? text : t(`pages.tickets.status.${status}`);
}

/** One ticket of the month: its day, slot and court, and each status its reads saw it take. */
function MonthLine({ ticket }: { ticket: MonthTicket }) {
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <li className={own.ticket}>
      <span className={styles.mono}>{f.date(ticket.play_date, "short")}</span>
      <span>
        {f.slot(ticket.slot)} · {f.court(ticket.court)}
      </span>
      <ol className={own.changes} aria-label={t("pages.quota.changes", { code: ticket.code })}>
        {ticket.changes.map((change) => (
          <li key={`${change.seen_at} ${change.status}`} className={own[change.status]}>
            {statusText(t, change.status, change.status_text)}{" "}
            <span className={styles.muted}>
              {f.time(change.seen_at)} {f.date(change.seen_at, "short")}
            </span>
          </li>
        ))}
        {ticket.changes.length === 0 && (
          <li className={own[ticket.status]}>{statusText(t, ticket.status, ticket.status_text)}</li>
        )}
      </ol>
    </li>
  );
}

/** The account's tickets played in `month`: what its quota of the month is counted from. */
function MonthTickets({ account, month }: { account: CustomerAccount; month: string }) {
  const { t } = useTranslation();
  const tickets = useMonthTickets(account.id, month, true);
  return (
    <QueryView query={tickets}>
      {(list) =>
        list.length === 0 ? (
          <p className={styles.muted}>{t("pages.quota.noTickets")}</p>
        ) : (
          <ul className={own.month} aria-label={t("pages.quota.monthTickets")}>
            {list.map((ticket) => (
              <MonthLine key={ticket.code} ticket={ticket} />
            ))}
          </ul>
        )
      }
    </QueryView>
  );
}

interface RowProps {
  account: CustomerAccount;
  columns: Column[];
  month: string;
}

/**
 * One account in a row: its name and number, what it booked of each sport, and a read again on
 * the check machine (the first), whichever machine the account is on, or none.
 */
function Row({ account, columns, month }: RowProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const run = useQuotaRun();
  const item = run.itemOf(account.id);
  const text = item === undefined ? run.error : run.textOf(item);
  const machineText = t("pages.ticket.instanceName", { number: 1 });
  return (
    <>
      <tr>
        <td>
          {account.label}
          {account.label !== "" && <br />}
          <span className={`${styles.muted} ${styles.mono}`}>{account.phone ?? ""}</span>
          <br />
          <ReadState account={account} />
        </td>
        {columns.map((column) => (
          <td key={column.key}>
            <Used
              reading={account.quota.find(
                (reading) =>
                  reading.month === month && (reading.sport ?? reading.utility) === column.key,
              )}
            />
          </td>
        ))}
        <td>
          <IconButton
            icon="ticket"
            label={t("pages.quota.monthTickets")}
            aria-expanded={open}
            onPress={() => setOpen(!open)}
          />
          {account.phone !== null && (
            <IconButton
              icon="refresh"
              label={t("pages.quota.readOn", { machine: machineText })}
              isDisabled={run.running}
              onPress={() => run.read([account.id])}
            />
          )}
          {text !== null && (
            <span role="status" className={styles.muted}>
              {text}
            </span>
          )}
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={columns.length + 2}>
            <MonthTickets account={account} month={month} />
          </td>
        </tr>
      )}
    </>
  );
}

interface TableProps {
  customer: Customer;
  month: string;
  months: string[];
  onMonth: (month: string) => void;
  /** Open the read of several accounts in one go. */
  onBatch: () => void;
}

/**
 * The table of a customer's accounts and sports in one month, with the months to choose from and
 * a link to the customer's tickets, which are what the quota counts.
 */
function Table({ customer, month, months, onMonth, onBatch }: TableProps) {
  const { t } = useTranslation();
  const { onCustomer } = useManagement();
  const columns = columnsOf(customer.accounts, month);
  return (
    <section aria-label={customer.name} className={own.body}>
      <div className={styles.cardHead}>
        <h2 className={`${styles.sectionTitle} ${styles.value}`}>
          {t("pages.quota.month", { month: `${month.slice(5)}/${month.slice(0, 4)}` })}
        </h2>
        {months.length > 1 && (
          <ChipGroup
            label={t("pages.quota.months")}
            hideLabel
            items={months.map((item) => ({
              id: item,
              label: `${item.slice(5)}/${item.slice(0, 4)}`,
            }))}
            selected={[month]}
            onChange={([item]) => item !== undefined && onMonth(item)}
          />
        )}
        <Link to={paths.tickets} className={own.tickets} onClick={() => onCustomer(customer.name)}>
          {t("pages.quota.tickets")}
        </Link>
        <Button size="small" onPress={onBatch}>
          {t("pages.quota.batch.open")}
        </Button>
      </div>
      {customer.accounts.length === 0 ? (
        <p className={styles.muted}>{t("pages.customers.noAccounts")}</p>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th>{t("pages.quota.account")}</th>
              {columns.map((column) => (
                <th key={column.key}>{sportName(t, column.sport, column.utility)}</th>
              ))}
              <th>
                <span className="visually-hidden">{t("quota.refresh.button")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {customer.accounts.map((account) => (
              <Row key={account.id} account={account} columns={columns} month={month} />
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

interface ColumnsProps {
  customers: readonly Customer[];
  /** The customer in the address, else the first found. */
  chosen: string | null;
  onChoose: (id: string) => void;
}

/** The customers on the left, marked when running out; the chosen one's table beside them. */
function Columns({ customers, chosen, onChoose }: ColumnsProps) {
  const { t } = useTranslation();
  const booking = useBookingMonth();
  const [query, setQuery] = useState("");
  const [chosenMonth, setChosenMonth] = useState<string | null>(null);
  const [batch, setBatch] = useState(false);
  const run = useQuotaRun();
  const months = monthsOf(customers);
  const month = chosenMonth ?? booking ?? months[0];
  if (month === undefined || customers.length === 0) {
    return <EmptyState title={t("pages.quota.empty")} />;
  }
  const found = customers.filter((customer) => customerFound(customer, query));
  const shown = found.find((customer) => customer.id === chosen) ?? found[0];
  return (
    <div className={layout.columns}>
      <CustomerList
        customers={found}
        shown={shown?.id ?? null}
        onChoose={onChoose}
        query={query}
        onQuery={setQuery}
        marked={(customer) => runningOut(customer, month)}
      />
      <div className={layout.detail}>
        {batch || (run.running && run.items.length > 1) ? (
          <QuotaBatch customers={customers} month={month} onClose={() => setBatch(false)} />
        ) : shown === undefined ? (
          <div className={own.body}>
            <EmptyState title={t("pages.customers.noMatch")} />
          </div>
        ) : (
          <Table
            customer={shown}
            month={month}
            months={months}
            onMonth={setChosenMonth}
            onBatch={() => setBatch(true)}
          />
        )}
      </div>
    </div>
  );
}

/**
 * What each customer's accounts booked of each sport's quota in a month, as the runs and the
 * reads asked for last saw it: the customers on the left, the one chosen in a table beside them,
 * a row an account, a column a sport. The address keeps the choice.
 */
export function QuotaTab() {
  const { t } = useTranslation();
  const customers = useCustomers();
  const [params, setParams] = useSearchParams();
  useQuotaProgress();
  return (
    <>
      <PageTitle>{t("pages.quota.title")}</PageTitle>
      <QueryView query={customers}>
        {(list) => (
          <Columns
            customers={list}
            chosen={params.get("customer")}
            onChoose={(id) => setParams({ customer: id }, { replace: true })}
          />
        )}
      </QueryView>
    </>
  );
}
