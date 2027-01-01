import { useTranslation } from "react-i18next";
import { Icon } from "../../components/Icon";
import { LinkButton } from "../../components/LinkButton";
import { paths } from "../../paths";
import { failureReason } from "../../reasons";
import { useFormat } from "../../useFormat";
import { Mark } from "../../components/Mark";
import { MachineRow, MachineTable } from "./MachineTable";
import { countTone, type MorningRow, useMorning } from "./model";
import { PartHead } from "./PartHead";

/**
 * One machine's 06:00 run: its mark (all booked, some, none), whose account, each slot booked
 * or not (why on hover), the day it booked for.
 */
function Machine({ row }: { row: MorningRow }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { machine, run } = row;
  const slots = run.slots; // in the order they were tried, as the backend gives them
  const failed = t("pages.overview.slot.failed");
  return (
    <MachineRow
      name={t("pages.ticket.instanceName", { number: machine.place + 1 })}
      to={`${paths.history}?run=${run.id}`}
      mark={
        <Mark
          tone={countTone(run.booked, run.total)}
          label={t("pages.overview.slot.count", { booked: run.booked, total: run.total })}
        />
      }
      date={run.play_date === null ? null : f.date(run.play_date, "short")}
      account={run.account}
      customer={run.customer}
    >
      <span className="flex flex-wrap items-center gap-1.5">
        {run.court !== null && <span className="mr-1">{f.court(run.court)}</span>}
        {slots.length === 0 ? (
          <Mark tone="danger" label={failed} why={failureReason(t, f, run.error)} />
        ) : (
          slots.map((slot) => (
            <span
              key={slot.slot}
              className="inline-flex items-center gap-1 rounded-control bg-tint px-1.5 py-0.5"
            >
              <Mark
                tone={slot.ok ? "success" : "danger"}
                label={slot.ok ? t("pages.overview.slot.booked") : failed}
                why={slot.ok ? undefined : failureReason(t, f, slot.reason)}
              />
              {f.slot(slot.slot)}
            </span>
          ))
        )}
      </span>
    </MachineRow>
  );
}

/**
 * How the newest 06:00 run went on each machine: each slot as a mark, why one failed on hover.
 * Nothing until the first run, or while it loads.
 */
export function Morning() {
  const { t } = useTranslation();
  const { rows } = useMorning();
  if (rows === undefined || rows.length === 0) {
    return null;
  }
  const title = t("pages.overview.last.title");
  return (
    <section aria-labelledby="morning-title" className="flex flex-col gap-3">
      <PartHead id="morning-title" title={title}>
        <LinkButton to={paths.tickets} size="small">
          <Icon name="ticket" />
          {t("pages.overview.tickets")}
        </LinkButton>
      </PartHead>
      <MachineTable label={title}>
        {rows.map((row) => (
          <Machine key={row.machine.key} row={row} />
        ))}
      </MachineTable>
    </section>
  );
}
