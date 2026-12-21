import { useTranslation } from "react-i18next";
import { Icon } from "../../components/Icon";
import { LinkButton } from "../../components/LinkButton";
import { capitalized, localToday } from "../../format";
import { paths } from "../../paths";
import { failureReason } from "../../reasons";
import { useFormat } from "../../useFormat";
import { MachineRow, MachineTable, Mark } from "./MachineTable";
import { type MorningRow, useMorning } from "./model";
import { PartHead } from "./PartHead";

/** One machine's 06:00 run: whose account, each slot booked or not (why on hover). */
function Machine({ row }: { row: MorningRow }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { machine, run } = row;
  const slots = [...run.slots].sort((a, b) => a.slot.localeCompare(b.slot));
  const failed = t("pages.overview.slot.failed");
  return (
    <MachineRow
      name={t("pages.ticket.instanceName", { number: machine.place + 1 })}
      to={`${paths.history}?run=${run.id}`}
      account={run.account}
      customer={run.customer}
    >
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {run.court !== null && <span>{f.court(run.court)}</span>}
        {slots.length === 0 ? (
          <Mark tone="danger" label={failed} why={failureReason(t, f, run.error)} />
        ) : (
          slots.map((slot) => (
            <span key={slot.slot} className="inline-flex items-center gap-1">
              <Mark
                tone={slot.ok ? "success" : "danger"}
                label={slot.ok ? t("pages.overview.slot.booked") : failed}
                why={slot.ok ? undefined : failureReason(t, f, slot.reason)}
              />
              <span className="font-medium">{f.slot(slot.slot)}</span>
            </span>
          ))
        )}
      </span>
    </MachineRow>
  );
}

/**
 * How the newest 06:00 run went on each machine, this morning's or an earlier one: each slot as
 * a mark, why one failed on hover. Nothing until the first run, or while it loads.
 */
export function Morning() {
  const { t } = useTranslation();
  const f = useFormat();
  const { rows, start, playDate } = useMorning();
  if (rows === undefined || start === undefined) {
    return null;
  }
  const title = capitalized(f.when(start, localToday()));
  return (
    <section aria-labelledby="morning-title" className="flex flex-col gap-3">
      <PartHead
        id="morning-title"
        title={title}
        note={
          playDate === null
            ? undefined
            : t("pages.overview.playOn", { day: f.date(playDate, "short") })
        }
      >
        <LinkButton to={paths.history} size="small" variant="quiet">
          {t("pages.overview.history")}
          <Icon name="go" />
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
