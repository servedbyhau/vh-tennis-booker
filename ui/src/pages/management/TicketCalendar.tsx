import { useTranslation } from "react-i18next";
import type { Ticket } from "../../api/types";
import { cn } from "../../cn";
import { daysOf } from "../../months";
import { holdsSlot, toSend } from "../../tickets";
import { useFormat } from "../../useFormat";
import styles from "./TicketCalendar.module.css";

interface TicketCalendarProps {
  /** The month shown, "2026-12". */
  month: string;
  /** Its tickets as the filters keep them, but of every day. */
  tickets: readonly Ticket[];
  /** The day chosen, `null` for the whole month. */
  day: string | null;
  onDay: (day: string | null) => void;
  today: string;
}

/**
 * The month as a calendar, a week a row from Monday: each day with how many tickets hold a
 * slot, and a dot while one is still to send to its customer. A day over is faded, today
 * ringed. A press on a day lists its tickets alone, a press again the whole month.
 */
export function TicketCalendar({ month, tickets, day, onDay, today }: TicketCalendarProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const days = daysOf(month);
  const first = days[0] ?? `${month}-01`;
  // Monday first: Sunday (0) goes last.
  const lead = (new Date(`${first}T00:00`).getDay() + 6) % 7;
  const weekdays = t("pages.tickets.calendar.weekdays").split(",");
  return (
    <div className={styles.calendar}>
      <div aria-hidden="true" className={styles.weekdays}>
        {weekdays.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      <ul aria-label={t("pages.tickets.calendar.label")} className={styles.days}>
        {Array.from({ length: lead }, (_, index) => (
          <li key={`lead ${index}`} aria-hidden="true" />
        ))}
        {days.map((date) => {
          const list = tickets.filter((ticket) => ticket.play_date === date);
          const held = list.filter(holdsSlot).length;
          const unsent = list.filter((ticket) => toSend(ticket, today)).length;
          const words = [
            f.date(date),
            t("pages.tickets.count", { count: held }),
            unsent > 0 && t("pages.tickets.unsentCount", { count: unsent }),
          ];
          return (
            <li key={date}>
              <button
                type="button"
                aria-pressed={day === date}
                disabled={list.length === 0}
                className={cn(
                  styles.day,
                  date < today && styles.over,
                  date === today && styles.today,
                )}
                onClick={() => onDay(day === date ? null : date)}
              >
                {/* Named in words that hold the numbers shown (WCAG 2.5.3). */}
                <span className="sr-only">{words.filter(Boolean).join(", ")}</span>
                <span aria-hidden="true" className={styles.number}>
                  {Number(date.slice(8))}
                </span>
                {list.length > 0 && (
                  <span aria-hidden="true" className={styles.count}>
                    {held}
                  </span>
                )}
                {unsent > 0 && <span className={styles.dot} />}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
