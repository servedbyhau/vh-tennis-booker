import { useTranslation } from "react-i18next";
import type { TaskItem, Ticket } from "../../api/types";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { useMachines } from "../../machines";
import { useTaskLock } from "../../taskTime";
import { ticketCustomer } from "../../tickets";
import { useFormat } from "../../useFormat";
import { machineName } from "../home/ticketText";
import { tooLate, type useCancelRun } from "./cancelling";
import own from "./Batch.module.css";
import styles from "./TicketsPage.module.css";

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
 * failed. It stays open while the cancel runs: Escape closes it only before or after.
 */
export function TicketCancels(props: TicketCancelsProps) {
  const { tickets, asked, asking, run, onStart, onClose } = props;
  const { t } = useTranslation();
  const f = useFormat();
  const machines = useMachines();
  // No cancel starts in the time before the morning booking (lock.py check_task_time).
  const lock = useTaskLock();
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
  const failed = run.items.filter((item) => item.state === "failed");
  // Those too late to cancel stay as they are: a cancel again would fail as well.
  const again = failed.filter((item) => !tooLate(item)).map((item) => item.key);
  const places = new Set(asked.map((ticket) => ticket.machine));
  const machine = asked[0]?.machine;

  const title = t("pages.tickets.cancels.title", { count: rows.length });
  return (
    <Dialog
      role="alertdialog"
      title={title}
      onClose={() => {
        if (!run.running) {
          onClose();
        }
      }}
      footer={
        <>
          {!started ? (
            <>
              <Button autoFocus onPress={onClose}>
                {t("pages.tickets.cancels.no")}
              </Button>
              <Button
                variant="danger"
                isDisabled={places.size > 1 || lock !== null}
                onPress={() => onStart(asked.map((ticket) => ticket.code))}
              >
                {t("pages.tickets.cancels.yes", { count: asked.length })}
              </Button>
            </>
          ) : run.running ? (
            <>
              <span role="status" className={styles.cancelsStatus}>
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
              <span role="status" className={styles.cancelsStatus}>
                {t("pages.tickets.cancels.ended", {
                  done: run.items.length - failed.length,
                  failed: failed.length,
                })}
              </span>
              {again.length > 0 && (
                <Button isDisabled={lock !== null} onPress={() => run.cancel(again)}>
                  {t("pages.tickets.cancels.again", { count: again.length })}
                </Button>
              )}
              <Button variant="primary" onPress={onClose}>
                {t("pages.tickets.cancels.close")}
              </Button>
            </>
          )}
        </>
      }
    >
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
      {!run.running && lock !== null && <p className={own.locked}>{lock}</p>}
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
      {run.error !== null && (
        <p role="alert" className={own.failed}>
          {run.error}
        </p>
      )}
    </Dialog>
  );
}
