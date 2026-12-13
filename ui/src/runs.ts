/** How a run is shown in the History: its stamp and how it started. */
import type { TFunction } from "i18next";
import type { RunSummary } from "./api/types";
import type { StatusTone } from "./components/tone";

type RunCounts = Pick<RunSummary, "dry_run" | "status" | "booked" | "total">;

export interface RunMark {
  text: string;
  tone: StatusTone;
}

/**
 * Return a run's stamp: "Đã đặt 2/2" as a success when every slot was booked, "Đặt được 1/2"
 * as a warning when only some were, "Không được 0/2" as a danger when none was. A dry run that
 * went through says "Chạy thử đạt", neutral: it booked nothing. A run going on is info.
 */
export function runStamp(t: TFunction, run: RunCounts): RunMark {
  if (run.status === "running") {
    return { text: t("runs.stamp.running"), tone: "info" };
  }
  if (run.status === "interrupted") {
    return { text: t("runs.stamp.interrupted"), tone: "warning" };
  }
  const counts = { booked: run.booked, total: run.total };
  if (run.dry_run) {
    if (run.booked === 0) {
      return { text: t("runs.stamp.dryFailed"), tone: "danger" };
    }
    return run.booked === run.total
      ? { text: t("runs.stamp.dry"), tone: "neutral" }
      : { text: t("runs.stamp.dryPartial", counts), tone: "warning" };
  }
  if (run.booked === 0) {
    // A run that stopped before any slot has no count to show.
    return {
      text: t(run.total === 0 ? "runs.stamp.failed" : "runs.stamp.none", counts),
      tone: "danger",
    };
  }
  return run.booked === run.total
    ? { text: t("runs.stamp.booked", counts), tone: "success" }
    : { text: t("runs.stamp.partial", counts), tone: "warning" };
}

/**
 * Return a run's mark for a row of a list, in as few characters as its stamp allows: "2/2",
 * "1/2" or "0/2", "✕" for a run that stopped before any slot;
 * a dry run reads "Thử", "Thử 1/2" or "Thử ✕". The tone is the stamp's.
 */
export function runMark(t: TFunction, run: RunCounts): RunMark {
  const { tone } = runStamp(t, run);
  if (run.status === "running" || run.status === "interrupted") {
    return { text: t(`runs.mark.${run.status}`), tone };
  }
  const counts = { booked: run.booked, total: run.total };
  if (run.dry_run) {
    if (run.booked === 0) {
      return { text: t("runs.mark.dryFailed"), tone };
    }
    return {
      text: t(run.booked === run.total ? "runs.mark.dry" : "runs.mark.dryCount", counts),
      tone,
    };
  }
  return { text: t(run.total === 0 ? "runs.mark.failed" : "runs.mark.count", counts), tone };
}

/** What starts a run (cli.run_trigger); the History tells the 06:00 runs from the others. */
const ORIGINS = ["scheduled", "manual", "dry_run"] as const;

/** Say how a run started ("theo hẹn giờ", "chạy tay"); an unknown value reads "không rõ". */
export function runOrigin(t: TFunction, trigger: string): string {
  return t(`runs.by.${ORIGINS.find((known) => known === trigger) ?? "unknown"}`);
}
