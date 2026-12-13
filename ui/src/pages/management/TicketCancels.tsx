import { type KeyboardEvent, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import type { TaskItem, Ticket } from "../../api/types";
import { Button } from "../../components/Button";
import { useMachines } from "../../machines";
import { ticketCustomer } from "../../tickets";
import { useFormat } from "../../useFormat";
import { machineName } from "../home/ticketText";
import type { useCancelRun } from "./cancelling";
import own from "./QuotaTab.module.css";
import styles from "./TicketsTab.module.css";

const STATE_CLASS: Record<TaskItem["state"], string | undefined> = {
  waiting: own.waiting,
  running: own.running,
  done: own.done,
  failed: own.failed,
};

interface TicketCancelsProps {
  /** Every ticket listed, to name those the cancel is of. */
  tickets: readonly Ticket[];
  /** The tickets asked about, while `asking`. */
  asked: readonly Ticket[];
  /** Whether the question shows; else how the cancel goes or went. */
  asking: boolean;
  run: ReturnType<typeof useCancelRun>;
  onStart: (codes: string[]) => void;
  onClose: () => void;
}

/**
 * The cancel of several tickets over the page: first the question, each ticket named, what the
 * machine will do and that it cannot be taken back; then how each ticket goes, with a stop that
 * waits for the ticket being cancelled; once over, how many went and a cancel again of those that
 * failed. It stays open while the cancel runs.
 */
export function TicketCancels(props: TicketCancelsProps) {
  const { tickets, asked, asking, run, onStart, onClose } = props;
  const { t } = useTranslation();
  const f = useFormat();
  const machines = useMachines();
  const dialog = useRef<HTMLDivElement>(null);
  const started = !asking;
  const rows =
    started && run.items.length > 0
      ? run.items.map((item) => ({
          code: item.key,
          ticket: tickets.find((ticket) => ticket.code === item.key),
          item,
        }))
      : asked.map((ticket) => ({ code: ticket.code, ticket, item: undefined }));
  const over = run.items.filter((item) => item.state === "done" || item.state === "failed");
  const failed = run.items.filter((item) => item.state === "failed").map((item) => item.key);
  const places = new Set(asked.map((ticket) => ticket.machine));
  const machine = asked[0]?.machine;

  useEffect(() => {
    const before = document.activeElement;
    dialog.current?.focus();
    return () => {
      if (before instanceof HTMLElement) {
        before.focus();
      }
    };
  }, []);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape" && !run.running) {
      event.stopPropagation();
      onClose();
    }
  }

  const title = t("pages.tickets.cancels.title", { count: rows.length });
  return createPortal(
    <div className={styles.backdrop}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={styles.cancels}
        onKeyDown={onKeyDown}
      >
        <h2 className={styles.cancelsTitle}>{title}</h2>
        {!started && machine !== undefined && (
          <p>
            {places.size > 1
              ? t("pages.tickets.cancels.many")
              : t("pages.tickets.cancels.question", {
                  machine: machineName(t, machines, machine),
                })}
          </p>
        )}
        {!started && <p className={own.failed}>{t("pages.tickets.cancels.warning")}</p>}
        <ul className={styles.cancelsList}>
          {rows.map(({ code, ticket, item }) => (
            <li key={code}>
              <span>
                {ticket === undefined
                  ? code
                  : t("pages.tickets.select.line", {
                      day: f.date(ticket.play_date),
                      slot: f.slot(ticket.slot),
                      court: f.court(ticket.court),
                      code,
                    })}
                {ticket !== undefined && (
                  <span className={styles.cancelsWho}>
                    {" · "}
                    {ticketCustomer(ticket) || t("pages.tickets.unknown")}
                  </span>
                )}
              </span>
              {item !== undefined && (
                <span className={STATE_CLASS[item.state]} title={item.reason ?? undefined}>
                  {run.textOf(item)}
                </span>
              )}
            </li>
          ))}
        </ul>
        <div className={styles.cancelsFoot}>
          {!started ? (
            <>
              <Button onPress={onClose}>{t("pages.tickets.cancels.no")}</Button>
              <Button
                variant="danger"
                isDisabled={places.size > 1}
                onPress={() => onStart(asked.map((ticket) => ticket.code))}
              >
                {t("pages.tickets.cancels.yes", { count: asked.length })}
              </Button>
            </>
          ) : run.running ? (
            <>
              <span role="status">
                {t("pages.tickets.cancels.progress", {
                  done: over.length,
                  count: run.items.length,
                })}
              </span>
              <Button onPress={run.stop} isDisabled={run.stopping}>
                {run.stopping
                  ? t("pages.tickets.cancels.stopping")
                  : t("pages.tickets.cancels.stop")}
              </Button>
            </>
          ) : (
            <>
              <span role="status">
                {t("pages.tickets.cancels.ended", {
                  done: run.items.length - failed.length,
                  failed: failed.length,
                })}
              </span>
              {failed.length > 0 && (
                <Button onPress={() => run.cancel(failed)}>
                  {t("pages.tickets.cancels.again", { count: failed.length })}
                </Button>
              )}
              <Button variant="primary" onPress={onClose}>
                {t("pages.tickets.cancels.close")}
              </Button>
            </>
          )}
        </div>
        {run.error !== null && (
          <p role="alert" className={own.failed}>
            {run.error}
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}
