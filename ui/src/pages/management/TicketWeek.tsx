import { useTranslation } from "react-i18next";
import type { Ticket } from "../../api/types";
import { localToday } from "../../format";
import { holdsSlot, ticketCustomer, toSend } from "../../tickets";
import { EmptyState } from "../../components/EmptyState";
import { useFormat } from "../../useFormat";
import { addDays } from "./board";
import { TicketStamp } from "./TicketStamp";
import styles from "./TicketsTab.module.css";

/** The days a week shows: today and the six after it. */
const WEEK_DAYS = 7;

interface TicketWeekProps {
  tickets: readonly Ticket[];
  onOpen: (code: string) => void;
}

/** The words and the mark of a ticket in the week: cancelled, not sent yet, or sent. */
function cellOf(ticket: Ticket) {
  if (!holdsSlot(ticket)) {
    return { title: "pages.tickets.status.cancelled", mark: styles.cellCancelled } as const;
  }
  return toSend(ticket)
    ? ({ title: "pages.tickets.unsent", mark: styles.cellUnsent } as const)
    : ({ title: "pages.tickets.sentMark", mark: "" } as const);
}

/**
 * The tickets of this week in a grid: a column a day, a row a slot, each ticket a button that
 * opens its picture, with its court, its account and customer, and its status as the app shows
 * it (processing apart from registered); a ticket not yet sent to its customer is marked, a
 * cancelled one faded.
 */
export function TicketWeek({ tickets, onOpen }: TicketWeekProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const today = localToday();
  const days = Array.from({ length: WEEK_DAYS }, (_, index) => addDays(today, index));
  const slots = [...new Set(tickets.map((ticket) => ticket.slot))].sort();
  if (slots.length === 0) {
    return <EmptyState title={t("pages.tickets.noneKept")} />;
  }
  return (
    <table className={styles.week}>
      <thead>
        <tr>
          <th scope="col" className={styles.weekSlot}>
            <span className="visually-hidden">{t("pages.tickets.slot")}</span>
          </th>
          {days.map((day) => (
            <th key={day} scope="col">
              {f.date(day, "short")}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {slots.map((slot) => (
          <tr key={slot}>
            <th scope="row" className={styles.weekSlot}>
              {f.slot(slot)}
            </th>
            {days.map((day) => (
              <td key={day}>
                {tickets
                  .filter((ticket) => ticket.play_date === day && ticket.slot === slot)
                  .map((ticket) => {
                    const cell = cellOf(ticket);
                    return (
                      <button
                        key={ticket.code}
                        type="button"
                        className={`${styles.cell} ${cell.mark}`}
                        title={t(cell.title)}
                        onClick={() => onOpen(ticket.code)}
                      >
                        <span className={styles.cellCourt}>{f.court(ticket.court)}</span>
                        <span className={styles.cellWho}>
                          {[ticket.account, ticketCustomer(ticket) || t("pages.tickets.unknown")]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        <TicketStamp ticket={ticket} />
                      </button>
                    );
                  })}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
