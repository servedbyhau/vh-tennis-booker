import { useMutationState, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { errorMessage } from "../../api/errors";
import { READ_QUOTA, useReadQuota, useStopQuota } from "../../api/mutations";
import { queryKeys, useQuotaTask } from "../../api/queries";
import type { TaskItem } from "../../api/types";

/** The exit codes of `court-booker quota` that have words of their own. */
const QUOTA_FAILURES = ["1", "2", "3", "4", "5"] as const;

/** The reason the engine gives each account left when the user stopped the read. */
export const STOPPED = "Stopped by the user";

/**
 * The reason the engine gives each job left when a task reached the time before the morning
 * booking (`MORNING` in src/court_booker/machine_task.py).
 */
export const MORNING = "Stopped before the scheduled run";

/**
 * The quota read on machine 1, of one account or several: start it, stop it, and how each
 * account goes, read every 2 s while it runs. Each part of the page that starts one has its
 * own, so a refusal shows where it was asked; how the accounts go shows everywhere while the
 * read runs, and once over if it was started on this page.
 */
export function useQuotaRun() {
  const { t } = useTranslation();
  const state = useQuotaTask();
  const start = useReadQuota();
  const stop = useStopQuota();
  const startedHere =
    useMutationState({ filters: { mutationKey: READ_QUOTA, status: "success" } }).length > 0;
  const task = state.data;
  const running = task?.running === true || start.isPending;
  const items = task !== undefined && (task.running || startedHere) ? task.items : [];

  /** Say how the account of `item` goes. */
  function textOf(item: TaskItem): string {
    if (item.state === "waiting") {
      return t("quota.refresh.waiting");
    }
    if (item.state === "running") {
      return t("quota.refresh.running");
    }
    if (item.state === "done") {
      return t("quota.refresh.done");
    }
    if (item.reason === STOPPED) {
      return t("quota.refresh.stopped");
    }
    if (item.reason === MORNING) {
      return t("quota.refresh.morning");
    }
    const exit = String(task?.exit_code);
    if (items.length === 1 && task?.running === false) {
      return t(`quota.refresh.failed.${QUOTA_FAILURES.find((known) => known === exit) ?? "other"}`);
    }
    return t("quota.refresh.failed.account");
  }

  return {
    running,
    items,
    error: start.isError ? errorMessage(t, start.error) : null,
    stopping: running && (stop.isPending || stop.isSuccess),
    itemOf: (accountId: string) => items.find((item) => item.key === accountId),
    textOf,
    read: (accountIds: string[]) => {
      stop.reset();
      start.mutate(accountIds);
    },
    stop: () => {
      stop.mutate();
    },
  };
}

/**
 * Read the customers, the overview and the tickets again each time the quota read going on is
 * done with an account, and once it is over: each read records what the app showed.
 */
export function useQuotaProgress() {
  const cache = useQueryClient();
  const task = useQuotaTask().data;
  const done = task?.items.filter((item) => item.state === "done").length ?? 0;
  const over = task?.running === false;

  useEffect(() => {
    if (done > 0 || over) {
      void cache.invalidateQueries({ queryKey: queryKeys.customers });
      void cache.invalidateQueries({ queryKey: queryKeys.overview });
      // The read records the tickets' status in the app: one cancelled there shows so.
      void cache.invalidateQueries({ queryKey: queryKeys.tickets });
    }
  }, [done, over, cache]);
}
