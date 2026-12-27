import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useMonthTickets } from "../../api/queries";
import type { CustomerAccount, MonthTicket, QuotaReading, TicketChange } from "../../api/types";
import { cn } from "../../cn";
import { Icon } from "../../components/Icon";
import { QueryView } from "../../components/QueryView";
import { leftOf, lockOf, monthText, sportName } from "../../quota";
import { useFormat } from "../../useFormat";
import styles from "./AccountQuota.module.css";

interface LeftProps {
  reading: QuotaReading;
  /** Whether to name its sport: the customer's accounts read several in the month. */
  named: boolean;
}

/**
 * What an account has left of one sport in a month, as the account choice shows it: a bare
 * count, or a lock once none is left (amber while a ticket may still be cancelled, red for
 * good); what it means and when it was read on hover.
 */
function Left({ reading, named }: LeftProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const sport = sportName(t, reading.sport ?? null, reading.utility);
  const month = monthText(reading.month);
  const read = `${sport}: ${t("quota.read", {
    used: reading.used,
    limit: reading.month_limit,
    month,
    time: f.time(reading.read_at),
    day: f.date(reading.read_at, "short"),
  })}`;
  const lock = lockOf(reading);
  if (lock !== null) {
    const why = t(`pages.setup.account.${lock}Why`, {
      used: reading.used,
      limit: reading.month_limit,
      month,
    });
    return (
      <span className={cn(styles.left, styles[lock])} title={`${why} · ${read}`}>
        {named && <span>{sport}</span>}
        <Icon name="lock" />
        <span className="visually-hidden">
          {t(`pages.setup.account.${lock}`)} ({why}. {read})
        </span>
      </span>
    );
  }
  const left = leftOf(reading);
  const tip = t("pages.setup.account.leftTip", { count: left, month });
  return (
    <span className={cn(styles.left, styles.enough)} title={`${tip} · ${read}`}>
      {named && `${sport} `}
      {left}
      <span className="visually-hidden">
        {" "}
        ({tip}. {read})
      </span>
    </span>
  );
}

interface QuotaMarksProps {
  account: CustomerAccount;
  month: string;
  /** The sports the customer's accounts read in the month, in their order. */
  sports: readonly string[];
}

/** What the account has left in `month` of each sport read, or that the month is not read. */
export function QuotaMarks({ account, month, sports }: QuotaMarksProps) {
  const { t } = useTranslation();
  const readings = account.quota.filter((reading) => reading.month === month);
  if (readings.length === 0) {
    const unread = t("pages.customers.unread", { month: monthText(month) });
    return (
      <span className={cn(styles.left, styles.unread)} title={unread}>
        ?<span className="visually-hidden"> ({unread})</span>
      </span>
    );
  }
  const order = (reading: QuotaReading) => sports.indexOf(reading.sport ?? reading.utility);
  return (
    <>
      {[...readings]
        .sort((a, b) => order(a) - order(b))
        .map((reading) => (
          <Left
            key={reading.sport ?? reading.utility}
            reading={reading}
            named={sports.length > 1}
          />
        ))}
    </>
  );
}

/**
 * A read of the account that failed after its last whole one, so what it has left may be old:
 * a warning sign, when and why on hover.
 */
export function ReadProblem({ account }: { account: CustomerAccount }) {
  const { t } = useTranslation();
  const f = useFormat();
  const failed = account.not_read_at ?? null;
  // A refused login says more, and is why each read fails until the login is saved again.
  if (failed === null || (account.login_refused_at ?? null) !== null) {
    return null;
  }
  const words = t("pages.quota.notRead", { time: f.time(failed), day: f.date(failed, "short") });
  const reason = account.not_read_reason ?? "";
  return (
    <span className={styles.problem} title={reason === "" ? words : `${words} · ${reason}`}>
      <Icon name="warn" />
      <span className="visually-hidden">
        {words}
        {reason !== "" && ` (${reason})`}
      </span>
    </span>
  );
}

/**
 * The app refused the account's saved login as a wrong password: Court Booker does not type it
 * in again until it is saved again, so the user must act. A red pill, when and what to do on
 * hover and for a screen reader.
 */
export function LoginRefused({ account }: { account: CustomerAccount }) {
  const { t } = useTranslation();
  const f = useFormat();
  const refused = account.login_refused_at ?? null;
  if (refused === null) {
    return null;
  }
  const hint = t("pages.quota.refusedHint", {
    time: f.time(refused),
    day: f.date(refused, "short"),
  });
  return (
    <span className={cn(styles.left, styles.usedUp)} title={hint}>
      <Icon name="warn" />
      {t("pages.quota.refused")}
      <span className="visually-hidden">{hint}</span>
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
    <li className={styles.ticket}>
      <span className={styles.day}>{f.date(ticket.play_date, "short")}</span>
      <span>
        {f.slot(ticket.slot)} · {f.court(ticket.court)}
      </span>
      <ol className={styles.changes} aria-label={t("pages.quota.changes", { code: ticket.code })}>
        {ticket.changes.map((change) => (
          <li key={`${change.seen_at} ${change.status}`} className={styles[change.status]}>
            {statusText(t, change.status, change.status_text)}{" "}
            <span className={styles.muted}>
              {f.time(change.seen_at)} {f.date(change.seen_at, "short")}
            </span>
          </li>
        ))}
        {ticket.changes.length === 0 && (
          <li className={styles[ticket.status]}>
            {statusText(t, ticket.status, ticket.status_text)}
          </li>
        )}
      </ol>
    </li>
  );
}

/** The account's tickets played in `month`: what its quota of the month is counted from. */
export function MonthTickets({ account, month }: { account: CustomerAccount; month: string }) {
  const { t } = useTranslation();
  const tickets = useMonthTickets(account.id, month, true);
  return (
    <QueryView query={tickets}>
      {(list) =>
        list.length === 0 ? (
          <p className={styles.none}>{t("pages.quota.noTickets")}</p>
        ) : (
          <ul className={styles.month} aria-label={t("pages.quota.monthTickets")}>
            {list.map((ticket) => (
              <MonthLine key={ticket.code} ticket={ticket} />
            ))}
          </ul>
        )
      }
    </QueryView>
  );
}
