import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Ticket } from "../../api/types";
import { copyPictures, photoUrl, ticketsText } from "../../tickets";
import { useFormat } from "../../useFormat";

/** How long it shows how a copy went. */
const NOTICE_MS = 2500;
/** How long it shows how to paste the pictures copied, a longer sentence. */
const PICTURES_NOTICE_MS = 8000;
/** How long the words stay while the pictures are copied, at most. */
const COPYING_MS = 60_000;

/**
 * Copy tickets to paste where they are sent, and say for a moment how it went: their pictures
 * one after another, the last first, so Windows' clipboard history (Win+V) lists them in order;
 * their details under each customer's name; or their codes alone.
 */
export function useTicketCopy() {
  const { t } = useTranslation();
  const f = useFormat();
  const [notice, setNotice] = useState<{ text: string; ms: number } | null>(null);
  const [copying, setCopying] = useState(false);

  useEffect(() => {
    const timer = notice === null ? undefined : setTimeout(() => setNotice(null), notice.ms);
    return () => clearTimeout(timer);
  }, [notice]);

  function tell(text: string, ms = NOTICE_MS) {
    setNotice({ text, ms });
  }

  function copyText(text: string, count: number) {
    navigator.clipboard.writeText(text).then(
      () => tell(t("pages.tickets.select.copied", { count })),
      () => tell(t("pages.tickets.select.copyFailed")),
    );
  }

  return {
    /** How the last copy went, while it shows. */
    notice: notice?.text ?? null,
    /** Whether pictures are being copied. */
    copying,
    /** Copy the pictures of those of `tickets` that have one; one alone is pasted at once. */
    pictures(tickets: readonly Ticket[]) {
      const pictured = tickets.filter((ticket) => ticket.has_photo);
      const count = pictured.length;
      setCopying(true);
      tell(t("pages.tickets.select.copyingPhotos", { count }), COPYING_MS);
      copyPictures(pictured.map(photoUrl))
        .then(
          () =>
            count === 1
              ? tell(t("pages.tickets.copied"))
              : tell(t("pages.tickets.select.copiedPhotos", { count }), PICTURES_NOTICE_MS),
          () => tell(t("pages.tickets.select.copyFailed")),
        )
        .finally(() => setCopying(false));
    },
    /** Copy the day, slot, court and code of each ticket, under its customer's name. */
    details(tickets: readonly Ticket[]) {
      const text = ticketsText(
        tickets,
        (ticket) =>
          t("pages.tickets.select.line", {
            day: f.date(ticket.play_date),
            slot: f.slot(ticket.slot),
            court: f.court(ticket.court),
            code: ticket.code,
          }),
        t("pages.tickets.unknown"),
      );
      copyText(text, tickets.length);
    },
    /** Copy the tickets' codes, one a line. */
    codes(tickets: readonly Ticket[]) {
      copyText(tickets.map((ticket) => ticket.code).join("\n"), tickets.length);
    },
  };
}
