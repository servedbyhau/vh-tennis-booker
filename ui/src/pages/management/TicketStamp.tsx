import { useTranslation } from "react-i18next";
import type { Ticket } from "../../api/types";
import { Stamp } from "../../components/Stamp";
import type { StatusTone } from "../../components/tone";

/** Booked is a success, a ticket still being processed is info, one not used is a warning;
 * cancelled and used are over, so neutral. */
const TONES = {
  registered: "success",
  processing: "info",
  cancelled: "neutral",
  used: "neutral",
  unused: "warning",
  other: "neutral",
} as const satisfies Record<Ticket["status"], StatusTone>;

/** A ticket's status as a small stamp; one not known here in the app's own words. */
export function TicketStamp({ ticket }: { ticket: Pick<Ticket, "status" | "status_text"> }) {
  const { t } = useTranslation();
  return (
    <Stamp tone={TONES[ticket.status]} size="small">
      {ticket.status === "other" ? ticket.status_text : t(`pages.tickets.status.${ticket.status}`)}
    </Stamp>
  );
}
