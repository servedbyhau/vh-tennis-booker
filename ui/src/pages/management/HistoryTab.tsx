import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import { useMonthRuns } from "../../api/queries";
import type { RunSummary } from "../../api/types";
import { Checkbox } from "../../components/Checkbox";
import { Icon, type IconName } from "../../components/Icon";
import { MonthPicker } from "../../components/MonthPicker";
import { PageTitle } from "../../components/PageTitle";
import { QueryView } from "../../components/QueryView";
import { EmptyState } from "../../components/EmptyState";
import { Stamp } from "../../components/Stamp";
import { useLatestMonth, useMonth } from "../../months";
import { failureReason } from "../../reasons";
import { runMark, runOrigin, runStamp } from "../../runs";
import { useFormat } from "../../useFormat";
import { useMachines } from "../../machines";
import styles from "./HistoryTab.module.css";
import { useManagement } from "./state";
import { RunDetail } from "./RunDetail";
import { runHolder, runShortTitle } from "../home/runText";

/** Return the run asked for in the address (`?run=12`), if it is a run id. */
function requestedRun(params: URLSearchParams): number | undefined {
  const id = Number(params.get("run"));
  return Number.isInteger(id) && id > 0 ? id : undefined;
}

/**
 * Each slot of a run by its start: "✓ 18:00", "✕ 19:00"; a dry run marks a slot it went
 * through with "○", having booked nothing. Why a slot failed shows on hover and in the run
 * itself, so the row stays one line. A run that stopped before any slot says why.
 */
function SlotMarks({ run }: { run: RunSummary }) {
  const { t } = useTranslation();
  const f = useFormat();
  if (run.slots.length === 0) {
    return run.error === null ? null : (
      <span className={styles.slots}>
        <span className={styles.failed}>✕ {failureReason(t, f, run.error)}</span>
      </span>
    );
  }
  return (
    <span className={styles.slots}>
      {run.slots.map(({ slot, ok, reason }) => {
        const start = f.slotStart(slot);
        if (!ok) {
          const why = failureReason(t, f, reason);
          return (
            <span key={slot} className={styles.failed} title={why}>
              ✕ {start}
              <span className="visually-hidden"> {why}</span>
            </span>
          );
        }
        return run.dry_run ? (
          <span key={slot}>○ {start}</span>
        ) : (
          <span key={slot} className={styles.booked}>
            ✓ {start}
          </span>
        );
      })}
    </span>
  );
}

/** The icon of how a run started: a clock on schedule, a person by hand or as a dry run. */
const ORIGIN_ICONS: Record<string, IconName> = {
  scheduled: "clock",
  manual: "person",
  dry_run: "person",
};

/**
 * When a run started, short ("15/10 08:32", the day alone on schedule), after the icon of how
 * it started; whose account it booked with ends it.
 */
function StartedAt({ run }: { run: RunSummary }) {
  const { t } = useTranslation();
  const f = useFormat();
  const origin = runOrigin(t, run.trigger);
  const icon = ORIGIN_ICONS[run.trigger];
  const machines = useMachines();
  const holder = runHolder(t, run, machines);
  return (
    <span className={styles.when} title={origin}>
      {icon !== undefined && <Icon name={icon} />}
      <span className="visually-hidden">{origin} </span>
      {f.date(run.started_at, "short")}
      {/* A run on schedule starts at the wake time, the same every day. */}
      {run.trigger === "scheduled" ? "" : ` ${f.time(run.started_at)}`}
      {holder !== "" && (
        <span className={styles.holder} title={holder}>
          {` · ${run.customer ?? holder}`}
        </span>
      )}
    </span>
  );
}

/**
 * One run in two lines: what it booked and its mark ("2/2"), then each slot and when it
 * started; it opens the run, where the full stamp, the reasons and the steps are.
 */
function RunRow({ run, shown }: { run: RunSummary; shown: boolean }) {
  const { t } = useTranslation();
  const f = useFormat();
  const mark = runMark(t, run);
  const stamp = runStamp(t, run);
  return (
    <li className={styles.item}>
      <Link to={{ search: `?run=${run.id}` }} replace aria-current={shown} className={styles.row}>
        <span className={styles.head}>
          <span className={styles.title}>{runShortTitle(t, f, run)}</span>
          <span title={stamp.text}>
            <span aria-hidden="true">
              <Stamp tone={mark.tone} size="small">
                {mark.text}
              </Stamp>
            </span>
            <span className="visually-hidden">{stamp.text}</span>
          </span>
        </span>
        <span className={styles.line}>
          <SlotMarks run={run} />
          <StartedAt run={run} />
        </span>
      </Link>
    </li>
  );
}

interface RunListProps {
  month: string;
  onMonth: (month: string) => void;
  withDry: boolean;
  onWithDry: (on: boolean) => void;
  /** The run shown beside the list, if any. */
  shown: number | undefined;
}

/**
 * The runs that started in the month, newest first: real bookings only unless dry runs are
 * asked for. Leaving dry runs out sends no request.
 */
function RunList({ month, onMonth, withDry, onWithDry, shown: shownRun }: RunListProps) {
  const { t } = useTranslation();
  const runs = useMonthRuns(month);
  const latest = useLatestMonth();
  return (
    <>
      <div className={styles.toolbar}>
        <MonthPicker month={month} onMonth={onMonth} latest={latest} />
        <Checkbox isSelected={withDry} onChange={onWithDry}>
          {t("pages.history.withDry")}
        </Checkbox>
      </div>
      <div className={styles.scroll}>
        <QueryView
          query={runs}
          isEmpty={(list) => list.length === 0}
          empty={t("pages.history.empty")}
        >
          {(list) => {
            const shown = withDry ? list : list.filter((run) => !run.dry_run);
            return shown.length > 0 ? (
              <ul className={styles.list}>
                {shown.map((run) => (
                  <RunRow key={run.id} run={run} shown={run.id === shownRun} />
                ))}
              </ul>
            ) : (
              <EmptyState title={t("pages.history.emptyReal")} />
            );
          }}
        </QueryView>
      </div>
    </>
  );
}

/**
 * The History, a month at a time: the runs that started in it on the left, and on the right
 * the one the address asks for (`?run=12`) with every step, else the newest listed, so the
 * page never opens on an empty half.
 */
export function HistoryTab() {
  const { t } = useTranslation();
  const { withDry, onWithDry } = useManagement();
  const [month, setMonth] = useMonth();
  const [params, setParams] = useSearchParams();
  const runs = useMonthRuns(month);
  const newest = runs.data?.find((run) => withDry || !run.dry_run)?.id;
  const runId = requestedRun(params) ?? newest;

  function chooseMonth(next: string) {
    setMonth(next);
    // The month's newest run shows beside its list, not one of the month left.
    setParams({}, { replace: true });
  }

  return (
    <div className={styles.columns}>
      <PageTitle>{t("pages.history.title")}</PageTitle>
      <section aria-label={t("pages.history.title")} className={styles.runs}>
        <RunList
          month={month}
          onMonth={chooseMonth}
          withDry={withDry}
          onWithDry={onWithDry}
          shown={runId}
        />
      </section>
      <div className={styles.run}>
        {runId !== undefined && <RunDetail key={runId} runId={runId} />}
      </div>
    </div>
  );
}
