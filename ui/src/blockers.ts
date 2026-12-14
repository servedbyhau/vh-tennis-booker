/**
 * What stands between the next 06:00 run and a booking, each with the fix beside it: the
 * Today page lists them, the header counts the ones that stop it. Only what would cost a
 * booking is here; how the last run went and the tickets to send are told on the Today page
 * on their own.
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

/** What fixes a blocker: a page to open, or the daily booking switched on right here. */
export type BlockerFix = { label: string; to: string } | { label: string; switchOn: true };

export interface Blocker {
  /** Stable among renders: the kind, and the machine for a machine's own. */
  id: string;
  /** `danger`: nothing is booked (by that machine) until it is fixed; `warning`: less is. */
  tone: "danger" | "warning";
  /** The machines' places it is about; empty: the whole PC. */
  places: number[];
  /** What is wrong, in one short sentence. */
  text: string;
  /** The same in a few words, under its machine on the Today page; `text` for the whole PC. */
  brief: string;
  fix: BlockerFix;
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
  const { accountless, clashing, short, stale } = useReadiness();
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
      brief: t("blockers.scheduleOff"),
      fix: { label: t("blockers.fix.switchOn"), switchOn: true },
    });
  } else if (data.wake_blocked) {
    blockers.push({
      id: "wake-blocked",
      tone: "danger",
      places: [],
      text: t("blockers.wakeBlocked", { wake: data.schedule.wake_at }),
      brief: t("blockers.wakeBlocked", { wake: data.schedule.wake_at }),
      fix: { label: t("blockers.fix.settings"), to: paths.settings },
    });
  }
  const problem = setupProblem(setup.facts);
  if (problem?.kind === "mumu") {
    blockers.push({
      id: "no-mumu",
      tone: "danger",
      places: [],
      text: t("blockers.noMumu"),
      brief: t("blockers.noMumu"),
      fix: { label: t("blockers.fix.installMumu"), to: `${paths.setup}?step=mumu` },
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
              brief: t("blockers.brief.noMachine"),
              fix: { label: t("blockers.fix.makeMachine"), to: `${paths.setup}?step=mumu` },
            }
          : {
              id: `no-app-${place}`,
              tone: "danger",
              places: [place],
              text: t("blockers.noApp"),
              brief: t("blockers.brief.noApp"),
              fix: { label: t("blockers.fix.installApp"), to: `${paths.setup}?step=app` },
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
      brief:
        words === undefined
          ? t("blockers.brief.noAccount")
          : t(`blockers.brief.released.${lock}`, words),
      fix: { label: t("blockers.fix.chooseAccount"), to: machinePath(place) },
    });
  }
  for (const clash of clashing) {
    const [first = 0, ...others] = clash.places;
    blockers.push({
      id: `clash-${clash.court}-${clash.slot}`,
      tone: "warning",
      places: clash.places,
      text: t("blockers.clash", {
        machines: clash.places.map((place) => place + 1).join(", "),
        court: f.court(clash.court),
        start: f.slotStart(clash.slot),
      }),
      brief: t("blockers.brief.clash", {
        machines: clash.places.map((place) => place + 1).join(", "),
        start: f.slotStart(clash.slot),
      }),
      fix: { label: t("blockers.fix.changeSlots"), to: machinePath(others.at(-1) ?? first) },
    });
  }
  for (const item of short) {
    blockers.push({
      id: `short-${item.place}`,
      tone: "warning",
      places: [item.place],
      text: t("blockers.short", { left: item.left, slots: item.slots }),
      brief: t("blockers.brief.short", { left: item.left, slots: item.slots }),
      fix: { label: t("blockers.fix.quota"), to: `${paths.quota}?customer=${item.customer}` },
    });
  }
  for (const item of stale) {
    blockers.push({
      id: `stale-read-${item.place}`,
      tone: "warning",
      places: [item.place],
      text: t("blockers.staleRead", { time: f.time(item.since), day: f.date(item.since, "short") }),
      brief: t("blockers.brief.staleRead"),
      fix: { label: t("blockers.fix.quota"), to: `${paths.quota}?customer=${item.customer}` },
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
  key: "pages.today.state.blocked" | "pages.today.state.check" | "pages.today.state.ready";
} {
  if (blockers.some(({ tone }) => tone === "danger")) {
    return { tone: "danger", key: "pages.today.state.blocked" };
  }
  if (blockers.length > 0) {
    return { tone: "warning", key: "pages.today.state.check" };
  }
  return { tone: "success", key: "pages.today.state.ready" };
}
