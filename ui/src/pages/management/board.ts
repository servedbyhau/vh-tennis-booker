/** Days, for the statistics and the tickets' week. */
import { localToday } from "../../format";

/** Return `day` ("2026-11-25") moved by `days`. */
export function addDays(day: string, days: number): string {
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  const moved = new Date(year, month - 1, date + days);
  return localToday(moved);
}
