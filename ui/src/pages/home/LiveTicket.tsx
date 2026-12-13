import { useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useRunSteps } from "../../api/runSteps";
import type { Step } from "../../api/types";
import { Icon } from "../../components/Icon";
import { Overline } from "../../components/Overline";
import { stepMessage } from "../../steps";
import { useFormat } from "../../useFormat";
import styles from "./LiveTicket.module.css";
import { progressOf } from "./progress";
import { TicketFrame } from "./TicketFrame";

interface LiveProps {
  steps: readonly Step[];
  /** The MuMu instance, named when several book side by side. */
  instance?: number;
  /** Ends with the note that the choices wait for the run; once, under the last ticket. */
  locked?: boolean;
}

/**
 * The run as it goes: the slot being booked large with its round and the progress on top,
 * every step so far under the perforation with the newest one marked, then the slots still
 * to come. It is drawn from the steps the live feed brings: no request per step.
 */
function Live({ steps, instance, locked = true }: LiveProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const id = useId();
  const listRef = useRef<HTMLOListElement>(null);
  const progress = progressOf(steps);
  const big = progress.current ?? progress.slots[0];
  const round = big === undefined ? 0 : progress.slots.indexOf(big) + 1;

  // Keep the newest step in view as the list grows past the ticket: only the slots still
  // to come follow it.
  useEffect(() => {
    const list = listRef.current;
    if (list !== null) {
      list.scrollTop = list.scrollHeight;
    }
  }, [steps.length]);

  const title =
    progress.date !== undefined && progress.court !== undefined
      ? t(progress.dryRun ? "pages.ticket.live.dryRun" : "pages.ticket.live.booking", {
          day: f.date(progress.date),
          court: f.court(progress.court),
        })
      : t("pages.ticket.live.preparing");
  const top = (
    <>
      <div className={styles.head}>
        <Overline as="h2" id={id}>
          {instance === undefined
            ? title
            : t("pages.ticket.live.instance", { index: instance, text: title })}
        </Overline>
        {round > 0 && (
          <span className={styles.round}>
            {t("pages.ticket.live.round", { round, rounds: progress.slots.length })}
          </span>
        )}
      </div>
      <div className={styles.now}>
        {big !== undefined && <p className={styles.slot}>{f.slot(big)}</p>}
        <div className={styles.progress}>
          <p>
            <strong className={styles.count}>
              {progress.booked}/{progress.slots.length}
            </strong>{" "}
            {t(progress.dryRun ? "pages.ticket.live.through" : "pages.ticket.live.booked")}
          </p>
          <div aria-hidden="true" className={styles.bars}>
            {progress.states.map(({ slot, state }) => (
              <span key={slot} className={`${styles.bar} ${styles[state]}`} />
            ))}
          </div>
        </div>
      </div>
    </>
  );

  return (
    <TicketFrame aria-labelledby={id} top={top} contained>
      <ol ref={listRef} className={styles.steps}>
        {steps.map((step, index) => {
          const message = stepMessage(t, f, step);
          const newest = index === steps.length - 1 && !progress.finished;
          const mark = message.tone === "failed" ? "✕" : "✓";
          return (
            <li
              key={step.id}
              aria-current={newest ? "step" : undefined}
              className={newest ? `${styles.step} ${styles.newest}` : styles.step}
            >
              <span aria-hidden="true" className={styles.marker}>
                {newest ? (
                  <span className={styles.dot} />
                ) : (
                  <span className={message.tone === "failed" ? styles.no : styles.yes}>{mark}</span>
                )}
              </span>
              <span className={styles.text}>{message.text}</span>
              <span className={styles.time}>
                {newest ? t("pages.ticket.live.running") : f.clock(step.time)}
              </span>
            </li>
          );
        })}
        {progress.waiting.map((slot) => (
          <li key={slot} className={`${styles.step} ${styles.waiting}`}>
            <span aria-hidden="true" className={styles.marker}>
              <span className={styles.ring} />
            </span>
            <span className={styles.text}>
              {t("pages.ticket.live.waiting", { slot: f.slot(slot) })}
            </span>
          </li>
        ))}
      </ol>
      {locked && (
        <p className={styles.locked}>
          <Icon name="lock" />
          {t("pages.ticket.live.locked")}
        </p>
      )}
    </TicketFrame>
  );
}

function LiveSteps({
  runId,
  several,
  locked,
}: {
  runId: number;
  several: boolean;
  locked: boolean;
}) {
  const { run, steps } = useRunSteps(runId);
  const instance = several ? (run.data?.device ?? undefined) : undefined;
  return <Live steps={steps} instance={instance} locked={locked} />;
}

/**
 * The tickets while a booking or a dry run holds the emulator, in place of the choices: one
 * per run, as each MuMu instance books in a run of its own, named when there are several. It
 * says "Đang chuẩn bị" while the run has not written a step yet.
 */
export function LiveTicket({ runs }: { runs: readonly number[] }) {
  if (runs.length === 0) {
    return <Live steps={[]} />;
  }
  return (
    <div className={styles.tickets}>
      {runs.map((runId, index) => (
        <LiveSteps
          key={runId}
          runId={runId}
          several={runs.length > 1}
          locked={index === runs.length - 1}
        />
      ))}
    </div>
  );
}
