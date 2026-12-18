import {
  useDiscord,
  useKeepOn,
  useOverview,
  useSetupReport,
  useTimeSync,
  useZalo,
} from "./api/queries";
import { useMachines } from "./machines";
import { type SetupFacts, STEPS, type StepId, stepsDone } from "./setupSteps";

/**
 * Gather what the Setup's steps are told from and whether each is done. `background` is the
 * header's use: the checks, which ask MuMu, are read when the app opens and every 15 minutes, not
 * on each focus as on the Setup page. `left` is the steps not done, `null` until all is read.
 */
export function useSetupSteps(background = false) {
  const report = useSetupReport(background);
  const keepOn = useKeepOn();
  const timeSync = useTimeSync();
  const zalo = useZalo();
  const discord = useDiscord();
  const overview = useOverview();
  const machines = useMachines();
  const facts: SetupFacts = {
    keepOn: keepOn.data?.on,
    timeSync: timeSync.data?.on,
    report: report.data,
    machines,
    zalo: zalo.data?.linked,
    discord: discord.data?.linked,
  };
  const done = stepsDone(facts);
  const read =
    report.isFetched &&
    keepOn.isFetched &&
    timeSync.isFetched &&
    zalo.isFetched &&
    discord.isFetched &&
    overview.isFetched;
  const left: StepId[] | null =
    report.data === undefined || !read ? null : STEPS.filter((step) => !done[step]);
  return { report, overview, facts, done, read, left };
}
