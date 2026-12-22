import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { errorMessage } from "../../api/errors";
import { useStartDryRun } from "../../api/mutations";
import { useRuns } from "../../api/queries";
import type { RunSummary, ScheduleState } from "../../api/types";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { Mark } from "../../components/Mark";
import { BOOKING_CLOSES, inBookingHours, quietEnd } from "../../quiet";
import { failureReason } from "../../reasons";
import { useFormat } from "../../useFormat";
import { useNow } from "../../useNow";
import { BookNow } from "./BookNow";
import { dryRunStyles as styles } from "./dryRunStyles";

/**
 * The newest dry run in a line: its day and time, then a mark for how it went (why it did not
 * pass on hover).
 */
function LastDryRun({ run }: { run: RunSummary | undefined }) {
  const { t } = useTranslation();
  const f = useFormat();
  if (run === undefined) {
    return <p>{t("pages.setup.dryRun.none")}</p>;
  }
  if (run.status === "running") {
    return null;
  }
  let mark: ReactNode;
  if (run.status === "ok") {
    mark = <Mark tone="success" label={t("pages.setup.dryRun.passed")} />;
  } else if (run.status === "interrupted") {
    mark = <Mark tone="warning" label={t("pages.setup.dryRun.stopped")} />;
  } else {
    const reason = run.error ?? run.slots.find((slot) => !slot.ok)?.reason ?? null;
    mark = (
      <Mark
        tone="danger"
        label={t("pages.setup.dryRun.failed")}
        why={failureReason(t, f, reason)}
      />
    );
  }
  return (
    <p className="flex items-center gap-1.5">
      {t("pages.setup.dryRun.last", {
        day: f.date(run.started_at.slice(0, 10), "short"),
        time: f.time(run.started_at),
      })}
      {mark}
    </p>
  );
}

/**
 * A dry run and how the last one went, and a booking now beside it. The dry run walks the whole
 * booking and stops before "Xác nhận". It may start from 5 minutes after the start time (the
 * scheduled run keeps the emulator until then) until the app closes, which the tooltip tells
 * when it may not, and none starts while another run holds the emulator.
 */
export function DryRun({ schedule, running }: { schedule: ScheduleState; running: boolean }) {
  const { t } = useTranslation();
  const dryRun = useStartDryRun();
  const from = quietEnd(schedule.start_at);
  const open = inBookingHours(useNow(), from);
  const last = useRuns({ dry_run: true, limit: 1 });
  let line = last.data !== undefined && <LastDryRun run={last.data[0]} />;
  if (running) {
    line = <p>{t("pages.overview.live.locked")}</p>;
  } else if (dryRun.isError) {
    line = (
      <p role="alert" className={styles.failed}>
        {errorMessage(t, dryRun.error)}
      </p>
    );
  }
  return (
    <div className={styles.dryRun}>
      <div className={styles.line}>{line}</div>
      <div className={styles.buttons}>
        {/* A disabled button takes no pointer, so the words of why are on what holds it. */}
        <span
          className={styles.button}
          title={open ? undefined : t("pages.setup.dryRun.hours", { from, to: BOOKING_CLOSES })}
        >
          <Button
            className={styles.fill}
            isDisabled={running || dryRun.isPending || !open}
            onPress={() => dryRun.mutate()}
          >
            <Icon name="play" />
            {t(dryRun.isPending ? "pages.setup.dryRun.starting" : "pages.setup.dryRun.button")}
          </Button>
        </span>
        <BookNow schedule={schedule} running={running} />
      </div>
    </div>
  );
}
