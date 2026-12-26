import { type WheelEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Ticket } from "../../api/types";
import { cn } from "../../cn";
import { IconButton } from "../../components/IconButton";
import { daysOf } from "../../months";
import { holdsSlot, toSend } from "../../tickets";
import { useFormat } from "../../useFormat";
import styles from "./DayStrip.module.css";

interface DayStripProps {
  /** The month shown, "2026-12". */
  month: string;
  /** Its tickets as the filters keep them, but of every day. */
  tickets: readonly Ticket[];
  /** The day chosen, `null` for the whole month. */
  day: string | null;
  onDay: (day: string | null) => void;
  today: string;
}

/** Return the day the strip opens on: today in its month, else the first with a ticket. */
function firstShown(days: readonly string[], tickets: readonly Ticket[], today: string): string {
  if (days.includes(today)) {
    return today;
  }
  const played = new Set(tickets.map((ticket) => ticket.play_date));
  return days.find((date) => played.has(date)) ?? days[0] ?? today;
}

/**
 * The days of the month in a row, two weeks in sight: each with its weekday, number and how
 * many tickets hold a slot, and an amber dot while one is still to send to its customer. A
 * day over is faded, today ringed. The arrows, a wheel or a swipe move it; it opens with today
 * in the middle (in another month its first day with a ticket). A press on a day lists its
 * tickets alone, a press again the whole month.
 */
export function DayStrip({ month, tickets, day, onDay, today }: DayStripProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const days = daysOf(month);
  const weekdays = t("pages.tickets.days.weekdays").split(",");
  const strip = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: false });
  const placed = useRef(false);
  const opening = firstShown(days, tickets, today);

  // The month opens on its day, once; scrolling it afterwards is the user's. The scroll that
  // follows tells which ends show.
  useEffect(() => {
    const list = strip.current;
    const target = list?.querySelector<HTMLElement>(`[data-day="${opening}"]`);
    if (placed.current || list === null || target === null || target === undefined) {
      return;
    }
    placed.current = true;
    list.scrollLeft = target.offsetLeft - (list.clientWidth - target.offsetWidth) / 2;
  }, [opening]);

  /** Tell whether the strip shows its first day or its last. */
  function measure(list: HTMLUListElement) {
    setEnds({
      start: list.scrollLeft <= 1,
      end: list.scrollLeft + list.clientWidth >= list.scrollWidth - 1,
    });
  }

  /** Move the strip a week back (-1) or on (1): half of what shows. */
  function move(weeks: number) {
    const list = strip.current;
    if (list !== null) {
      list.scrollLeft += (weeks * list.clientWidth) / 2;
    }
  }

  /** Let an upright wheel move the strip sideways too. */
  function wheel(event: WheelEvent<HTMLUListElement>) {
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      event.currentTarget.scrollLeft += event.deltaY;
    }
  }

  return (
    <div className={styles.strip}>
      <IconButton
        icon="back"
        label={t("pages.tickets.days.earlier")}
        isDisabled={ends.start}
        onPress={() => move(-1)}
      />
      <ul
        ref={strip}
        aria-label={t("pages.tickets.days.label")}
        className={styles.days}
        onScroll={(event) => measure(event.currentTarget)}
        onWheel={wheel}
      >
        {days.map((date) => {
          const list = tickets.filter((ticket) => ticket.play_date === date);
          const held = list.filter(holdsSlot).length;
          const unsent = list.filter((ticket) => toSend(ticket, today)).length;
          const words = [
            f.date(date),
            t("pages.tickets.count", { count: held }),
            unsent > 0 && t("pages.tickets.unsentCount", { count: unsent }),
          ];
          // Monday first: Sunday (0) goes last.
          const weekday = weekdays[(new Date(`${date}T00:00`).getDay() + 6) % 7];
          return (
            <li key={date} data-day={date}>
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
                <span aria-hidden="true" className={styles.weekday}>
                  {weekday}
                </span>
                <span aria-hidden="true" className={styles.number}>
                  {Number(date.slice(8))}
                </span>
                <span aria-hidden="true" className={styles.count}>
                  {list.length > 0 ? t("pages.tickets.count", { count: held }) : "·"}
                </span>
                {unsent > 0 && <span className={styles.dot} />}
              </button>
            </li>
          );
        })}
      </ul>
      <IconButton
        icon="forward"
        label={t("pages.tickets.days.later")}
        isDisabled={ends.end}
        onPress={() => move(1)}
      />
    </div>
  );
}
