import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { DAYS_SHOWN, runDay } from "../days";
import type { Overview, RunSummary } from "./types";
import {
  type EventsQuery,
  getAccountLogin,
  getAccounts,
  getAppInstallTask,
  getCancel,
  getKeepOn,
  getTimeSync,
  getMumuInstances,
  getNewMachineTask,
  getQuotaTask,
  getRoom,
  getOverview,
  getRun,
  getNotifications,
  getZalo,
  getDiscord,
  getSettings,
  getSetup,
  listEvents,
  listRuns,
  listCustomers,
  listMonthTickets,
  listTickets,
  type RunsQuery,
} from "./endpoints";

/**
 * The cache keys of the backend data. A list key starts with its kind, so invalidating
 * `["runs"]` refreshes every filtered History page at once.
 */
export const queryKeys = {
  overview: ["overview"] as const,
  runs: (query: RunsQuery = {}) => ["runs", query] as const,
  runDays: ["runs", "days"] as const,
  run: (runId: number) => ["run", runId] as const,
  events: (query: EventsQuery = {}) => ["events", query] as const,
  settings: ["settings"] as const,
  mumuInstances: ["mumuInstances"] as const,
  notifications: ["notifications"] as const,
  zalo: ["zalo"] as const,
  discord: ["discord"] as const,
  keepOn: ["keepOn"] as const,
  timeSync: ["timeSync"] as const,
  setup: ["setup"] as const,
  accounts: ["accounts"] as const,
  tickets: ["tickets"] as const,
  /** Under `tickets`, so what reads the tickets again reads these too. */
  monthOfTickets: (month: string) => ["tickets", "every", month] as const,
  /** Under `tickets`, so what reads the tickets again reads these too. */
  monthTickets: (accountId: string, month: string) =>
    ["tickets", "month", accountId, month] as const,
  cancel: ["cancel"] as const,
  quotaTask: ["quotaTask"] as const,
  newMachineTask: ["newMachineTask"] as const,
  room: ["room"] as const,
  appInstallTask: ["appInstallTask"] as const,
  customers: ["customers"] as const,
  accountLogin: (id: string) => ["accountLogin", id] as const,
};

/** How often the Overview is read while a run is starting or letting go of the emulator. */
export const SETTLING_POLL_MS = 2000;

/**
 * Return how often to read the Overview again, or false. A run writes its first step a
 * moment after taking the lock and gives the lock back a moment after its last step, and
 * no step marks that moment; auto setup (`court-booker setup --auto`) ends the same way. Only then is the Overview read
 * every 2 s, never while a booking goes on (the run is "running" then).
 */
export function settlingInterval(overview: Overview | undefined): number | false {
  const running = overview?.running;
  if (running === null || running === undefined) {
    return false;
  }
  const settling = !booking(running.trigger) || overview?.last_run?.status !== "running";
  return settling ? SETTLING_POLL_MS : false;
}

/**
 * Tell whether a task that holds the emulator books (a booking or a dry run, whose steps show as
 * they go), unlike auto setup, a ticket cancel and a quota read.
 */
export function booking(trigger: string): boolean {
  return trigger !== "setup" && trigger !== "cancel" && trigger !== "quota";
}

/** How often the ticket cancel going on is read again. */
export const CANCEL_POLL_MS = 2000;

/** Read the ticket cancel started last, again every 2 s while it goes on. */
export function useCancelState() {
  return useQuery({
    queryKey: queryKeys.cancel,
    queryFn: getCancel,
    refetchInterval: (query) => (query.state.data?.running === true ? CANCEL_POLL_MS : false),
  });
}

/** Read whether this PC has room for one more MuMu instance. */
export function useRoom(enabled: boolean) {
  return useQuery({ queryKey: queryKeys.room, queryFn: getRoom, enabled });
}

/** Read the app install started last from the app, every 2 s while it goes on. */
export function useAppInstallTask() {
  return useQuery({
    queryKey: queryKeys.appInstallTask,
    queryFn: getAppInstallTask,
    refetchInterval: (query) => (query.state.data?.running === true ? CANCEL_POLL_MS : false),
  });
}

/** Read the new machine made last from the app, every 2 s while it is made. */
export function useNewMachineTask() {
  return useQuery({
    queryKey: queryKeys.newMachineTask,
    queryFn: getNewMachineTask,
    refetchInterval: (query) => (query.state.data?.running === true ? CANCEL_POLL_MS : false),
  });
}

/** Read the quota read started last from the app, every 2 s while it runs. */
export function useQuotaTask() {
  return useQuery({
    queryKey: queryKeys.quotaTask,
    queryFn: getQuotaTask,
    refetchInterval: (query) => (query.state.data?.running === true ? CANCEL_POLL_MS : false),
  });
}

/** Read everything the Overview shows. */
export function useOverview() {
  return useQuery({
    queryKey: queryKeys.overview,
    queryFn: getOverview,
    refetchInterval: (query) => settlingInterval(query.state.data),
  });
}

/** Read the runs of the History list. */
export function useRuns(query: RunsQuery = {}) {
  return useQuery({ queryKey: queryKeys.runs(query), queryFn: () => listRuns(query) });
}

/** The most runs a page of days may bring: far more than ten days ever hold. */
export const RUN_DAYS_LIMIT = 500;

/**
 * Return where the page after `page` starts (its last run), or undefined when no older
 * run is left: a page holds fewer days than asked only once the oldest day is in it.
 */
export function nextRunDays(page: RunSummary[]): number | undefined {
  const full = new Set(page.map(runDay)).size === DAYS_SHOWN || page.length === RUN_DAYS_LIMIT;
  return full ? page.at(-1)?.id : undefined;
}

/**
 * Read every run, newest first, ten days of runs at a time; `fetchNextPage` reads the ten
 * days before. A run starting or finishing marks `["runs"]` stale, so the pages shown are
 * read again.
 */
export function useRunDays() {
  return useInfiniteQuery({
    queryKey: queryKeys.runDays,
    queryFn: ({ pageParam }) =>
      listRuns({ days: DAYS_SHOWN, limit: RUN_DAYS_LIMIT, before: pageParam }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: nextRunDays,
    select: (data) => data.pages.flat(),
  });
}

/** Read one run in full. */
export function useRun(runId: number) {
  return useQuery({ queryKey: queryKeys.run(runId), queryFn: () => getRun(runId) });
}

/** Read the activity log. */
export function useEvents(query: EventsQuery = {}) {
  return useQuery({ queryKey: queryKeys.events(query), queryFn: () => listEvents(query) });
}

/** Read the booking settings. */
export function useSettings() {
  return useQuery({ queryKey: queryKeys.settings, queryFn: getSettings });
}

/**
 * Read the MuMu instances on this PC, once: an instance is made or deleted in MuMu, and the
 * app is opened again after that.
 */
export function useMumuInstances() {
  return useQuery({
    queryKey: queryKeys.mumuInstances,
    queryFn: getMumuInstances,
    staleTime: Infinity,
  });
}

/** How often the header checks the PC and its MuMu instances again. */
export const SETUP_POLL_MS = 15 * 60_000;

/**
 * Check the PC and its MuMu instances, never retried: the checks ask MuMu, and the backend
 * refuses them while a run uses it. The Setup page reads them again on each mount and focus;
 * the header (`background`) when the app opens and every 15 minutes.
 */
export function useSetupReport(background = false) {
  return useQuery({
    queryKey: queryKeys.setup,
    queryFn: getSetup,
    retry: false,
    ...(background && {
      staleTime: SETUP_POLL_MS,
      refetchOnWindowFocus: false,
      refetchInterval: SETUP_POLL_MS,
    }),
  });
}

/** Read whether the PC is kept on while plugged in; Windows is read again on each mount. */
export function useKeepOn() {
  return useQuery({ queryKey: queryKeys.keepOn, queryFn: getKeepOn });
}

/** Read whether the Windows clock is set to NTP time before each wake. */
export function useTimeSync() {
  return useQuery({ queryKey: queryKeys.timeSync, queryFn: getTimeSync });
}

/** Read the notification settings. */
export function useNotifications() {
  return useQuery({ queryKey: queryKeys.notifications, queryFn: getNotifications });
}

/** Read whether runs send to Zalo, and to whom. */
export function useZalo() {
  return useQuery({ queryKey: queryKeys.zalo, queryFn: getZalo });
}

/** Read whether runs send to Discord, and through which webhook. */
export function useDiscord() {
  return useQuery({ queryKey: queryKeys.discord, queryFn: getDiscord });
}

/** Read the subdivision each MuMu instance's account told last. */
export function useAccounts() {
  return useQuery({ queryKey: queryKeys.accounts, queryFn: getAccounts });
}

/** Read every machine's tickets of `month`; a run that read them again marks them stale. */
export function useTickets(month: string) {
  return useQuery({
    queryKey: queryKeys.monthOfTickets(month),
    queryFn: () => listTickets(month),
    // The month before stays in sight while the next one is read.
    placeholderData: keepPreviousData,
  });
}

/** Read the saved login of an account for its form; nothing keeps it once the form is shut. */
export function useAccountLogin(id: string) {
  return useQuery({
    queryKey: queryKeys.accountLogin(id),
    queryFn: () => getAccountLogin(id),
    staleTime: 0,
    gcTime: 0,
  });
}

/** Read an account's tickets of `month`, with their statuses, while `enabled` (shown). */
export function useMonthTickets(accountId: string, month: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.monthTickets(accountId, month),
    queryFn: () => listMonthTickets(accountId, month),
    enabled,
  });
}

/** Read the customers, each with their accounts. */
export function useCustomers() {
  return useQuery({ queryKey: queryKeys.customers, queryFn: listCustomers });
}
