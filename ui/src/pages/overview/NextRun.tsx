import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useOverview } from "../../api/queries";
import { machinePath } from "../../blockers";
import { cn } from "../../cn";
import { Icon } from "../../components/Icon";
import { LinkButton } from "../../components/LinkButton";
import { Loading } from "../../components/States";
import { TONE_ICONS } from "../../components/toneIcons";
import { paths } from "../../paths";
import { useFormat } from "../../useFormat";
import { Mark } from "../../components/Mark";
import { MachineRow, MachineTable } from "./MachineTable";
import { type NextRow, useNextRun } from "./model";
import { PartHead } from "./PartHead";

/**
 * A machine of the next run: its state as a mark (why on hover), its account, what it books and
 * for which day.
 */
function Machine({ row, playDate }: { row: NextRow; playDate: string }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { machine, booking, attached } = row.facts;
  // In the order the run tries them, as the Schedule page lists them: the first is round 1.
  const slots = booking?.slots ?? [];
  const dropped = row.tone === "danger" || row.tone === "neutral";
  const state =
    row.tone === "neutral"
      ? t("pages.overview.state.skip", { day: f.date(playDate, "short") })
      : t(
          row.tone === "danger"
            ? "pages.overview.state.blocked"
            : row.tone === "warning"
              ? "pages.overview.state.check"
              : "pages.overview.state.ready",
        );
  return (
    <MachineRow
      name={t("pages.ticket.instanceName", { number: machine.place + 1 })}
      to={machinePath(machine.place)}
      mark={<Mark tone={row.tone} label={state} why={row.books ? row.why : undefined} />}
      date={f.date(playDate, "short")}
      dropped={dropped}
      account={attached === null ? t("pages.overview.mumuAccount") : attached.account.label || null}
      customer={attached?.customer.name ?? null}
    >
      {booking !== undefined && (
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1">{f.court(booking.court)}</span>
          {slots.map((slot) => (
            <span
              key={slot}
              className={cn(
                "rounded-control bg-tint px-1.5 py-0.5",
                dropped && "text-muted line-through",
              )}
            >
              {f.slot(slot)}
            </span>
          ))}
        </span>
      )}
    </MachineRow>
  );
}

/**
 * The next 06:00 run: what stops the whole PC, each a link to where it is fixed, then each
 * machine switched on with its state as a mark. Changes are made on the Schedule page.
 */
export function NextRun() {
  const { t } = useTranslation();
  const overview = useOverview();
  const { rows, shared } = useNextRun();
  const schedule = overview.data?.schedule;
  if (schedule === undefined) {
    return null;
  }
  const title = t("pages.overview.next.title");
  return (
    <section aria-labelledby="next-title" className="flex flex-col gap-3">
      <PartHead id="next-title" title={title}>
        <LinkButton to={paths.schedule} size="small">
          <Icon name="edit" />
          {t("pages.overview.editSchedule")}
        </LinkButton>
      </PartHead>
      {shared.map((blocker) => (
        <Link
          key={blocker.id}
          to={blocker.to}
          className="flex items-center gap-2 text-sm font-medium text-danger-text"
        >
          <Icon name={TONE_ICONS[blocker.tone]} />
          {blocker.text}
          <Icon name="go" />
        </Link>
      ))}
      {rows === undefined ? (
        <Loading />
      ) : (
        <MachineTable label={title}>
          {rows.map((row) => (
            <Machine key={row.facts.machine.key} row={row} playDate={schedule.next_play_date} />
          ))}
        </MachineTable>
      )}
    </section>
  );
}
