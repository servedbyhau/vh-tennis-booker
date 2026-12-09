/**
 * The steps of the Setup page, in the order a new PC takes them, and whether each is done. A
 * step is done once every machine the runs book with has what it needs; one not known yet (the
 * checks not read) is not done.
 */
import type { SetupReport } from "./api/types";
import { enabledMachines, type Machine } from "./machines";

export const STEPS = ["power", "mumu", "app", "zalo", "discord"] as const;

export type StepId = (typeof STEPS)[number];

/** What the steps are told from. */
export interface SetupFacts {
  /** Whether the PC is kept on; `undefined` while Windows is not read. */
  keepOn: boolean | undefined;
  /** Whether the clock is set to standard time before each wake; `undefined` while not read. */
  timeSync: boolean | undefined;
  report: SetupReport | undefined;
  machines: readonly Machine[];
  /** Whether a Zalo bot is linked; `undefined` while not read. */
  zalo: boolean | undefined;
  /** Whether a Discord webhook is linked; `undefined` while not read. */
  discord: boolean | undefined;
}

/** Return the MuMu instances of the machines the runs book with. */
function booked(machines: readonly Machine[]): number[] {
  return enabledMachines(machines).flatMap((machine) =>
    machine.mumuIndex === null ? [] : [machine.mumuIndex],
  );
}

/** Return the checks of each booked machine whose MuMu instance is on the PC. */
function present(facts: SetupFacts) {
  const indexes = booked(facts.machines);
  return (facts.report?.machines ?? []).filter((item) => indexes.includes(item.mumu_index));
}

/** Return the MuMu instances the runs book with that are not on the PC. */
export function missingMachines(facts: SetupFacts): number[] {
  if (facts.report === undefined) {
    return [];
  }
  const made = facts.report.machines.map((item) => item.mumu_index);
  return booked(facts.machines).filter((index) => !made.includes(index));
}

/** Return the MuMu instances of booked machines whose Vinhomes app is not there or not known. */
export function appMissing(facts: SetupFacts): number[] {
  return present(facts)
    .filter((item) => item.app !== "ok")
    .map((item) => item.mumu_index);
}

/** Tell whether each step is done. */
export function stepsDone(facts: SetupFacts): Record<StepId, boolean> {
  const report = facts.report;
  return {
    power: facts.keepOn === true && facts.timeSync === true,
    mumu:
      report !== undefined &&
      report.mumu !== "user" &&
      report.machines.length > 0 &&
      missingMachines(facts).length === 0,
    app: report !== undefined && present(facts).length > 0 && appMissing(facts).length === 0,
    // One chat is enough: the other step counts done with it.
    zalo: facts.zalo === true || facts.discord === true,
    discord: facts.zalo === true || facts.discord === true,
  };
}

/** What keeps the next booking from a machine, as the status line says it. */
export type SetupProblem =
  { kind: "mumu" } | { kind: "machines"; indexes: number[] } | { kind: "app"; indexes: number[] };

/**
 * Return what keeps a machine the runs book with from booking, worst first: no MuMu Player, a
 * MuMu instance not made, the Vinhomes app not there (one not known yet is no problem); else
 * `null`. The other steps have words of their own (the daily switch, the accounts) or keep
 * nothing from booking (the PC kept on, Zalo, Discord).
 */
export function setupProblem(facts: SetupFacts): SetupProblem | null {
  const report = facts.report;
  if (report === undefined) {
    return null;
  }
  if (report.mumu === "user") {
    return { kind: "mumu" };
  }
  const missing = missingMachines(facts);
  if (missing.length > 0) {
    return { kind: "machines", indexes: missing };
  }
  const noApp = present(facts)
    .filter((item) => item.app === "user")
    .map((item) => item.mumu_index);
  return noApp.length > 0 ? { kind: "app", indexes: noApp } : null;
}

/** Return the first step not done, else the first. */
export function firstOpen(done: Record<StepId, boolean>): StepId {
  return STEPS.find((step) => !done[step]) ?? STEPS[0];
}
