import { useTranslation } from "react-i18next";
import { useOverview } from "./api/queries";
import { inTaskTime, quietEnd, taskTimeStart } from "./quiet";
import { useNow } from "./useNow";

/**
 * Return why no task on a machine (a cancel, a quota read, an app install, a new machine) may
 * start now, else `null`: from half an hour before the wake time to 5 minutes after the start,
 * the backend refuses them (lock.py check_task_time), and one going on stops before its next job.
 */
export function useTaskLock(): string | null {
  const { t } = useTranslation();
  const now = useNow();
  const schedule = useOverview().data?.schedule;
  if (schedule === undefined || !inTaskTime(now, schedule.wake_at, schedule.start_at)) {
    return null;
  }
  return t("common.taskLocked", {
    from: taskTimeStart(schedule.wake_at),
    to: quietEnd(schedule.start_at),
  });
}
