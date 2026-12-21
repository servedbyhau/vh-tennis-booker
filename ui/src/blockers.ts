/**
 * What stands between the next 06:00 run and a booking, each with the page that fixes it: the
 * Overview marks each machine's state by them, the side bar counts the ones that stop it, the
 * Schedule page tells each machine's. Only what would cost a booking is here.
 */
import { useTranslation } from "react-i18next";
import type { StatusTone } from "./components/tone";
import { useOverview } from "./api/queries";
import { type Machine, useMachines } from "./machines";
import { paths } from "./paths";
import { useReadiness } from "./readiness";
import { monthText } from "./quota";
import { setupProblem } from "./setupSteps";
import { useFormat } from "./useFormat";
import { useSetupSteps } from "./useSetupSteps";

export interface Blocker {
  /** Stable among renders: the kind, and the machine for a machine's own. */
  id: string;
  /** `danger`: nothing is booked (by that machine) until it is fixed; `warning`: less is. */
  tone: "danger" | "warning";
  /** The machines' places it is about; empty: the whole PC. */
  places: number[];
  /** What is wrong, in one short sentence. */
  text: string;
  /** The page where it is fixed. */
  to: string;
  /** That page already tells it on its own: it need not be said there again. */
  told?: true;
}

/** Return the places of the machines on MuMu instances `indexes`. */
function placesOf(machines: readonly Machine[], indexes: readonly number[]): number[] {
  return machines
    .filter((item) => indexes.includes(item.mumuIndex ?? -1))
    .map(({ place }) => place);
}

/** Return the schedule page with machine `place` chosen. */
export function machinePath(place: number): string {
  return `${paths.schedule}?machine=${place + 1}`;
}

/**
 * Read what keeps the next run from booking, the ones that stop it first; `loaded` is false
 * until the overview is read, and nothing is told before. The setup checks are the header's
 * (read when the app opens and every 15 minutes).
 */
export function useBlockers(): { loaded: boolean; blockers: Blocker[] } {
  const { t } = useTranslation();
  const f = useFormat();
  const overview = useOverview();
  const machines = useMachines();
  const setup = useSetupSteps(true);
  const { accountless, stale } = useReadiness();
  const data = overview.data;
  if (data === undefined) {
    return { loaded: false, blockers: [] };
  }
  const blockers: Blocker[] = [];
  if (!data.schedule.enabled) {
    blockers.push({
      id: "schedule-off",
      tone: "danger",
      places: [],
      text: t("blockers.scheduleOff"),
      to: paths.settings,
    });
  } else if (data.wake_blocked) {
    blockers.push({
      id: "wake-blocked",
      tone: "danger",
      places: [],
      text: t("blockers.wakeBlocked", { wake: data.schedule.wake_at }),
      to: paths.settings,
    });
  }
  const problem = setupProblem(setup.facts);
  if (problem?.kind === "mumu") {
    blockers.push({
      id: "no-mumu",
      tone: "danger",
      places: [],
      text: t("blockers.noMumu"),
      to: `${paths.setup}?step=mumu`,
    });
  } else if (problem !== null) {
    for (const place of placesOf(machines, problem.indexes)) {
      blockers.push(
        problem.kind === "machines"
          ? {
              id: `no-machine-${place}`,
              tone: "danger",
              places: [place],
              text: t("blockers.noMachine"),
              to: `${paths.setup}?step=mumu`,
            }
          : {
              id: `no-app-${place}`,
              tone: "danger",
              places: [place],
              text: t("blockers.noApp"),
              to: `${paths.setup}?step=app`,
            },
      );
    }
  }
  for (const { place, mumuIndex } of accountless) {
    // Taken off by a quota read: why, rather than only that it has none.
    const why = data.released.find(({ device }) => device === mumuIndex);
    const lock = why?.lock === "used_up" ? "usedUp" : "held";
    const words =
      why === undefined
        ? undefined
        : {
            account: why.account ? `${why.customer} · ${why.account}` : why.customer,
            month: monthText(why.month),
            time: f.time(why.released_at),
            day: f.date(why.released_at, "short"),
          };
    blockers.push({
      id: `no-account-${place}`,
      tone: "danger",
      places: [place],
      text: words === undefined ? t("blockers.noAccount") : t(`blockers.released.${lock}`, words),
      to: machinePath(place),
      // The empty account picker says it; only why it was taken off is news there.
      ...(words === undefined && { told: true as const }),
    });
  }
  for (const item of stale) {
    blockers.push({
      id: `stale-read-${item.place}`,
      tone: "warning",
      places: [item.place],
      text: t("blockers.staleRead", { time: f.time(item.since), day: f.date(item.since, "short") }),
      to: `${paths.quota}?customer=${item.customer}`,
    });
  }
  return { loaded: true, blockers };
}

/** Return the blockers about machine `place`. */
export function blockersOf(blockers: readonly Blocker[], place: number): Blocker[] {
  return blockers.filter(({ places }) => places.includes(place));
}

/** Return the blockers about the whole PC. */
export function sharedBlockers(blockers: readonly Blocker[]): Blocker[] {
  return blockers.filter(({ places }) => places.length === 0);
}

/** A machine's state in words, worst first: what stops it, what costs a slot, else ready. */
export function stateOf(blockers: readonly Blocker[]): {
  tone: StatusTone;
  key: "pages.overview.state.blocked" | "pages.overview.state.check" | "pages.overview.state.ready";
} {
  if (blockers.some(({ tone }) => tone === "danger")) {
    return { tone: "danger", key: "pages.overview.state.blocked" };
  }
  if (blockers.length > 0) {
    return { tone: "warning", key: "pages.overview.state.check" };
  }
  return { tone: "success", key: "pages.overview.state.ready" };
}
