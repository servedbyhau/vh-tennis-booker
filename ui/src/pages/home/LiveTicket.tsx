import { useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../cn";
import { useRunSteps } from "../../api/runSteps";
import type { Step } from "../../api/types";
import { Icon } from "../../components/Icon";
import { Overline } from "../../components/Overline";
import { stepMessage } from "../../steps";
import { useFormat } from "../../useFormat";
import { progressOf } from "./progress";
import { TicketFrame } from "./TicketFrame";

/** The classes of the run's ticket; blue is what goes on now. */
const styles = {
  head: "flex min-h-(--touch-target) items-center justify-between gap-4",
  round: "text-sm font-semibold",
  now: "flex items-end justify-between gap-6",
  /* The slot being booked, large: what matters at 06:00. */
  slot: "text-display leading-none font-semibold tracking-tight whitespace-nowrap",
  progress: "flex flex-[0_0_200px] flex-col gap-2 pb-1.5 text-md",
  count: "text-xl",
  bars: "flex gap-1.5",
  bar: "h-2.5 flex-1 rounded-bar",
  booked: "bg-success-border",
  failed: "bg-danger-border",
  current: "bg-info-border",
  pending: "bg-tint ring-1 ring-line ring-inset",
  /* The steps scroll inside the ticket; the newest stays in view. */
  steps: "relative -mx-3 -mt-2 m-0 min-h-0 flex-auto list-none overflow-y-auto px-3 py-0",
  step: "flex items-center gap-3.5 border-b border-hairline py-2.5",
  marker: "flex w-4.5 flex-none justify-center font-bold",
  yes: "text-success-text",
  no: "text-danger-text",
  text: "min-w-0 flex-auto",
  time: "flex-none text-sm text-muted",
  /* The newest step: blue, a dot, "đang chạy". */
  newest:
    "-mx-3 rounded-button border-transparent bg-info-bg px-3 font-semibold text-info-text [&_span:last-child]:text-info-text",
  dot: "size-3 rounded-full bg-info-border",
  waiting: "border-b-0 text-muted",
  ring: "box-border size-3 rounded-full border border-faint",
  locked:
    "flex flex-none items-center gap-2.5 border-t border-hairline pt-3.5 pb-4.5 text-md text-muted",
  /* The tickets of the MuMu instances that book side by side, one under the other. */
  tickets: "grid gap-6",
} as const;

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
              className={cn(styles.step, newest && styles.newest)}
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
          <li key={slot} className={cn(styles.step, styles.waiting)}>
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
