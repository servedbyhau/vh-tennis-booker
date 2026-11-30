import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useCustomers } from "../../api/queries";
import type { CustomerAccount, Ticket } from "../../api/types";
import { IconButton } from "../../components/IconButton";
import { useMachines } from "../../machines";
import { paths } from "../../paths";
import { FEW_LEFT, leftOf, monthOf, readingsOf, sportName, useBookingMonth } from "../../quota";
import { useFormat } from "../../useFormat";
import { machineName } from "../home/ticketText";
import { useQuotaRefresh } from "./quotaRefresh";
import styles from "./TicketsTab.module.css";

interface QuotaItemProps {
  customerId: string;
  account: CustomerAccount;
  month: string;
  /** Whether to name the sport of each read: the accounts play more than one. */
  withSport: boolean;
}

/**
 * One account: its name, leading to its customer's quota, what it used of each sport this month,
 * and a read again in the app, which also brings the tickets' status there.
 */
function QuotaItem({ customerId, account, month, withSport }: QuotaItemProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const machines = useMachines();
  const refresh = useQuotaRefresh(account.device);
  const readings = readingsOf(account.quota, month);
  const left = Math.min(...readings.map(leftOf));
  const tone = left === 0 ? styles.quotaFull : left <= FEW_LEFT ? styles.quotaLow : "";
  return (
    <li className={`${styles.quotaItem} ${tone}`}>
      <Link
        to={`${paths.quota}?customer=${encodeURIComponent(customerId)}`}
        className={styles.quotaName}
      >
        {account.label || account.phone}
      </Link>
      {readings.length === 0 ? (
        <span className={styles.quotaNone}>{t("pages.tickets.quota.none")}</span>
      ) : (
        readings.map((reading) => (
          <span
            key={reading.sport ?? reading.utility}
            className={styles.quotaUsed}
            title={t("pages.quota.readAt", {
              time: f.time(reading.read_at),
              day: f.shortDate(reading.read_at),
            })}
          >
            {withSport && `${sportName(t, reading.sport, reading.utility)} `}
            {leftOf(reading) === 0
              ? t("pages.quota.full")
              : t("pages.quota.used", {
                  used: Math.min(reading.used, reading.month_limit),
                  limit: reading.month_limit,
                })}
          </span>
        ))
      )}
      {account.device !== null && (
        <IconButton
          icon="refresh"
          label={t("pages.quota.readOn", { machine: machineName(t, machines, account.device) })}
          disabled={refresh.running}
          onClick={refresh.read}
          className={styles.quotaRefresh}
        />
      )}
      {refresh.text !== null && (
        <span role="status" className={styles.quotaStatus}>
          {refresh.text}
        </span>
      )}
    </li>
  );
}

interface TicketQuotaProps {
  /** The tickets listed. */
  tickets: readonly Ticket[];
  /** The customer whose tickets are listed, `null` for every customer's. */
  customer: string | null;
}

/**
 * What each account used of its quota in the month the next booking is for, above the tickets:
 * the accounts on a machine and those with a ticket listed, of the customer chosen. The quota is
 * read from the same history page as the tickets, so a read again here also shows a ticket
 * cancelled in the app.
 */
export function TicketQuota({ tickets, customer }: TicketQuotaProps) {
  const { t } = useTranslation();
  const customers = useCustomers();
  const booking = useBookingMonth();
  // Until the overview tells it: the month of the latest day listed, the one booked last.
  const latest = tickets
    .map((ticket) => ticket.play_date)
    .sort()
    .at(-1);
  const month = booking ?? (latest === undefined ? undefined : monthOf(latest));
  if (customers.data === undefined || month === undefined) {
    return null;
  }
  const listed = new Set(tickets.map((ticket) => ticket.account_id));
  const shown = customers.data.flatMap((item) =>
    customer === null || item.name === customer
      ? item.accounts
          .filter((account) => account.device !== null || listed.has(account.id))
          .map((account) => ({ customerId: item.id, account }))
      : [],
  );
  if (shown.length === 0) {
    return null;
  }
  const sports = new Set(
    shown.flatMap(({ account }) =>
      readingsOf(account.quota, month).map((reading) => reading.sport ?? reading.utility),
    ),
  );
  const title = t("pages.tickets.quota.title", {
    month: `${month.slice(5)}/${month.slice(0, 4)}`,
  });
  return (
    <div className={styles.quota}>
      <Link to={paths.quota} className={styles.quotaTitle}>
        {title}
      </Link>
      <ul aria-label={title} className={styles.quotaList}>
        {shown.map(({ customerId, account }) => (
          <QuotaItem
            key={account.id}
            customerId={customerId}
            account={account}
            month={month}
            withSport={sports.size > 1}
          />
        ))}
      </ul>
    </div>
  );
}
