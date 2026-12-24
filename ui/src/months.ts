import { createContext, useContext, useState } from "react";
import { localToday } from "./format";
import { monthOf, useBookingMonth } from "./quota";

/** The whole months before this one whose records the data folder keeps (`retention.py`). */
export const KEPT_MONTHS = 12;

/** Return "2026-12", the month of `today`. */
export function thisMonth(today: string = localToday()): string {
  return monthOf(today);
}

/** Return `month` ("2026-12") moved by `months`. */
export function addMonths(month: string, months: number): string {
  const [year = 0, number = 1] = month.split("-").map(Number);
  const moved = year * 12 + number - 1 + months;
  return `${Math.floor(moved / 12)}-${String((moved % 12) + 1).padStart(2, "0")}`;
}

/** Return the days of `month` ("2026-12"), from its 1st to its last. */
export function daysOf(month: string): string[] {
  const [year = 0, number = 1] = month.split("-").map(Number);
  const count = new Date(year, number, 0).getDate();
  return Array.from(
    { length: count },
    (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`,
  );
}

/** Return the last month a page goes to: the next booking's (next month near a month's end). */
export function useLatestMonth(): string {
  const now = thisMonth();
  const booking = useBookingMonth();
  return booking !== undefined && booking > now ? booking : now;
}

/** The month shown and how to change it. */
export type MonthState = readonly [string, (month: string) => void];

/** The month the pages that show one show, kept while another page shows (`MonthProvider`). */
export const MonthContext = createContext<MonthState | null>(null);

/** Read the month shown and change it; this month, for the page alone, outside the app. */
export function useMonth(): MonthState {
  const shared = useContext(MonthContext);
  const own = useState(() => thisMonth());
  return shared ?? own;
}
