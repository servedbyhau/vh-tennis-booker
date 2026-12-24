import { useTranslation } from "react-i18next";
import { addMonths, KEPT_MONTHS, thisMonth } from "../months";
import { monthText } from "../quota";
import { Button } from "./Button";
import { IconButton } from "./IconButton";

interface MonthPickerProps {
  /** The month shown, "2026-12". */
  month: string;
  onMonth: (month: string) => void;
  /** The last month it goes to (`useLatestMonth`), this month if left out. */
  latest?: string;
}

/**
 * The month a page shows, with the one before and after it: from the first month still kept
 * to `latest`, and back to this month.
 */
export function MonthPicker({ month, onMonth, latest = thisMonth() }: MonthPickerProps) {
  const { t } = useTranslation();
  const now = thisMonth();
  const earliest = addMonths(now, -KEPT_MONTHS);
  return (
    <div role="group" aria-label={t("month.label")} className="flex items-center gap-1">
      <IconButton
        icon="back"
        label={t("month.previous")}
        isDisabled={month <= earliest}
        onPress={() => onMonth(addMonths(month, -1))}
      />
      <span
        aria-live="polite"
        className="min-w-32 text-center text-md font-semibold whitespace-nowrap tabular-nums"
      >
        {t("month.name", { month: monthText(month) })}
      </span>
      <IconButton
        icon="forward"
        label={t("month.next")}
        isDisabled={month >= latest}
        onPress={() => onMonth(addMonths(month, 1))}
      />
      {month !== now && (
        <Button size="small" variant="quiet" onPress={() => onMonth(now)}>
          {t("month.this")}
        </Button>
      )}
    </div>
  );
}
