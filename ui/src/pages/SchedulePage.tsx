import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { booking, useOverview } from "../api/queries";
import { PageHeader } from "../components/PageHeader";
import { QueryView } from "../components/QueryView";
import { machineAt, useMachines } from "../machines";
import { AccountPicker } from "./home/AccountPicker";
import { BookingTicket } from "./home/BookingTicket";
import { DryRun } from "./home/DryRun";
import { LiveTicket } from "./home/LiveTicket";
import { MachineRow } from "./home/SetupSwitches";
import { MachineCards } from "./schedule/MachineCards";
import styles from "./SchedulePage.module.css";

/** Return the machine `?machine=2` asks for (its place, 0 the first), the first if none. */
function askedMachine(asked: string | null, count: number): number {
  const number = Number(asked);
  return Number.isInteger(number) && number >= 1 ? Math.min(number - 1, count - 1) : 0;
}

/**
 * What each machine books at 06:00: the machines as cards on the left, the one pressed edited
 * on the right (switched on or off, the account it books with, then its court and slots on the
 * ticket), and under the cards the dry run and the booking now, which use every machine
 * switched on. The machine shown is in the address, so a link can open it.
 */
export function SchedulePage() {
  const { t } = useTranslation();
  const overview = useOverview();
  const machines = useMachines();
  const [params, setParams] = useSearchParams();
  const machine = askedMachine(params.get("machine"), machines.length);
  const shown = machineAt(machines, machine);

  function choose(place: number) {
    setParams({ machine: String(place + 1) }, { replace: true });
  }

  return (
    <div className={styles.page}>
      <PageHeader title={t("pages.schedule.title")} description={t("pages.schedule.description")} />
      <QueryView query={overview}>
        {(data) => {
          const running = data.running !== null;
          return (
            <div className={styles.columns}>
              <div className={styles.side}>
                <MachineCards machines={machines} machine={machine} onMachine={choose} />
                <section aria-labelledby="try-title" className={styles.card}>
                  <h2 id="try-title" className={styles.cardTitle}>
                    {t("pages.schedule.tryTitle")}
                  </h2>
                  <p className={styles.hint}>{t("pages.schedule.tryText")}</p>
                  <DryRun schedule={data.schedule} running={running} />
                </section>
              </div>
              <div className={styles.editor}>
                {shown.mumuIndex !== null && (
                  // Another machine starts with nothing open and no error of the last.
                  <section
                    key={shown.mumuIndex}
                    aria-label={t("pages.ticket.instanceName", { number: shown.place + 1 })}
                    className={styles.settings}
                  >
                    <MachineRow machine={shown} running={running} />
                    <AccountPicker mumuIndex={shown.mumuIndex} />
                  </section>
                )}
                {data.running !== null && booking(data.running.trigger) ? (
                  // A booking or a dry run: the run as it goes, in place of the choices.
                  <LiveTicket runs={data.running.runs} />
                ) : (
                  <BookingTicket overview={data} machine={machine} />
                )}
              </div>
            </div>
          );
        }}
      </QueryView>
    </div>
  );
}
