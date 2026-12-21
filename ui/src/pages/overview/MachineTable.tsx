import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { cn } from "../../cn";
import { Icon } from "../../components/Icon";
import { TABLE } from "../../components/table";
import { TONE_CLASSES, type StatusTone } from "../../components/tone";
import { TONE_ICONS } from "../../components/toneIcons";

/**
 * A table of machines, one row group each: the machine with its mark, its account, its court
 * and slots, the day of play. Both parts of the Overview use it, so they look the same.
 */
export function MachineTable({ label, children }: { label: string; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className={TABLE.frame}>
      <table aria-label={label} className={cn(TABLE.table, "table-fixed")}>
        <thead className={TABLE.head}>
          <tr>
            <th scope="col" className={cn(TABLE.th, "w-32")}>
              {t("pages.overview.column.machine")}
            </th>
            <th scope="col" className={cn(TABLE.th, "w-[30%]")}>
              {t("pages.overview.column.account")}
            </th>
            <th scope="col" className={TABLE.th}>
              {t("pages.overview.column.booking")}
            </th>
            <th scope="col" className={cn(TABLE.th, "w-32")}>
              {t("pages.overview.column.date")}
            </th>
          </tr>
        </thead>
        {children}
      </table>
    </div>
  );
}

/** A state as its icon in its colour; `label` says it to screen readers, `why` on hover. */
export function Mark({ tone, label, why }: { tone: StatusTone; label: string; why?: string }) {
  return (
    <span
      role="img"
      aria-label={why ? `${label}: ${why}` : label}
      title={why || label}
      className={cn("inline-flex flex-none", TONE_CLASSES[tone].text)}
    >
      <Icon name={TONE_ICONS[tone]} />
    </span>
  );
}

/**
 * One machine's row: its mark and name (a link), its account, what it books, the day of play
 * (struck through with its slots when it is not booked).
 */
export function MachineRow({
  name,
  to,
  mark,
  account,
  customer,
  date,
  dropped = false,
  children,
}: {
  name: string;
  to: string;
  mark: ReactNode;
  /** The day of play, already in words; `null` when not known. */
  date: string | null;
  dropped?: boolean;
  /** The account's name; `null` for none, `account` and `customer` may both be given. */
  account: string | null;
  customer: string | null;
  children: ReactNode;
}) {
  return (
    <tbody className={TABLE.group}>
      <tr>
        <td className={cn(TABLE.td, "font-semibold whitespace-nowrap")}>
          <span className="flex items-center gap-2">
            {mark}
            <Link to={to} className="text-ink no-underline hover:underline">
              {name}
            </Link>
          </span>
        </td>
        <td className={TABLE.td}>
          {(account ?? customer) !== null && (
            <span className="block truncate font-medium">{account ?? customer}</span>
          )}
          {account !== null && customer !== null && (
            <span className="block truncate text-xs text-muted">{customer}</span>
          )}
        </td>
        <td className={TABLE.td}>{children}</td>
        <td className={cn(TABLE.td, "whitespace-nowrap", dropped && "text-muted line-through")}>
          {date}
        </td>
      </tr>
    </tbody>
  );
}
