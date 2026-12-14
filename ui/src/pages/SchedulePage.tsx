import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { booking, useOverview } from "../api/queries";
import { PageHeader } from "../components/PageHeader";
import { QueryView } from "../components/QueryView";
import { useMachines } from "../machines";
import { BookingTicket } from "./home/BookingTicket";
import { DryRun } from "./home/DryRun";
import { LiveTicket } from "./home/LiveTicket";
import { MachineCards } from "./schedule/MachineCards";

/** Return the machine `?machine=2` asks for (its place, 0 the first), the first if none. */
function askedMachine(asked: string | null, count: number): number {
  const number = Number(asked);
  return Number.isInteger(number) && number >= 1 ? Math.min(number - 1, count - 1) : 0;
}

/**
 * What each machine books at 06:00: the machines as cards on the left, each with its switch,
 * its MuMu button and the account it books with; the court and slots of the one pressed on the
 * ticket on the right; under the cards the dry run and the booking now, which use every
 * machine switched on. The machine shown is in the address, so a link can open it.
 */
export function SchedulePage() {
  const { t } = useTranslation();
  const overview = useOverview();
  const machines = useMachines();
  const [params, setParams] = useSearchParams();
  const machine = askedMachine(params.get("machine"), machines.length);

  function choose(place: number) {
    setParams({ machine: String(place + 1) }, { replace: true });
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("pages.schedule.title")} description={t("pages.schedule.description")} />
      <QueryView query={overview}>
        {(data) => {
          const running = data.running !== null;
          return (
            <div className="grid grid-cols-[minmax(272px,1fr)_minmax(0,3fr)] items-start gap-5">
              <div className="flex min-w-0 flex-col gap-4">
                <MachineCards
                  machines={machines}
                  machine={machine}
                  running={running}
                  onMachine={choose}
                />
                <section
                  aria-labelledby="try-title"
                  className="flex flex-col gap-3 rounded-card bg-paper p-4 shadow-card"
                >
                  <h2 id="try-title" className="text-md font-semibold">
                    {t("pages.schedule.tryTitle")}
                  </h2>
                  <p className="text-sm text-muted">{t("pages.schedule.tryText")}</p>
                  <DryRun schedule={data.schedule} running={running} />
                </section>
              </div>
              <div className="flex min-w-0 flex-col gap-4">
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
