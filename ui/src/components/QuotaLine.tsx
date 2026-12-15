import { useTranslation } from "react-i18next";
import type { QuotaReading } from "../api/types";
import { leftOf, monthText, readingsOf, sportName } from "../quota";
import { useFormat } from "../useFormat";

interface QuotaLineProps {
  quota: readonly QuotaReading[];
  /** The month the next booking is for (`useBookingMonth`); nothing shows while unknown. */
  month: string | undefined;
}

/**
 * What an account has left of each sport's quota in the month the next booking is for, as a
 * run last read it on the app's history page: "Tennis còn 1/8". When it was read is in the
 * words a screen reader says and in the tooltip; none left is marked.
 */
export function QuotaLine({ quota, month }: QuotaLineProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const shown = readingsOf(quota, month);
  if (shown.length === 0) {
    return null;
  }
  return (
    <span className="flex flex-wrap gap-x-3 text-sm text-muted">
      {shown.map((reading) => {
        const left = leftOf(reading);
        const read = t("quota.read", {
          used: reading.used,
          limit: reading.month_limit,
          month: monthText(reading.month),
          time: f.time(reading.read_at),
          day: f.date(reading.read_at, "short"),
        });
        return (
          <span
            key={reading.utility}
            title={read}
            data-none={left === 0 || undefined}
            className="whitespace-nowrap data-none:font-semibold data-none:text-danger-text"
          >
            {t("quota.left", {
              sport: sportName(t, reading.sport, reading.utility),
              left,
              limit: reading.month_limit,
            })}
            <span className="visually-hidden"> ({read})</span>
          </span>
        );
      })}
    </span>
  );
}
