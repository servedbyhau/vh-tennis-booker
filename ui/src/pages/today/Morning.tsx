import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { cn } from "../../cn";
import { Icon } from "../../components/Icon";
import { LinkButton } from "../../components/LinkButton";
import { Loading } from "../../components/States";
import { Stamp } from "../../components/Stamp";
import { TABLE } from "../../components/table";
import { localToday } from "../../format";
import { paths } from "../../paths";
import { failureReason } from "../../reasons";
import { toSend } from "../../tickets";
import { useFormat } from "../../useFormat";
import { countTone, type MorningRow, useMorning } from "./model";
import { PartHead } from "./PartHead";

/** A slot booked or not, as its icon; `label` says it to screen readers and on hover. */
function Mark({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn("inline-flex", ok ? "text-success-text" : "text-danger-text")}
    >
      <Icon name={ok ? "check" : "failed"} />
    </span>
  );
}

/** Whether the tickets the run booked went to their customer, with a way to send the rest. */
function Tickets({ row }: { row: MorningRow }) {
  const { t } = useTranslation();
  if (row.tickets === undefined || row.run.booked === 0) {
    return null;
  }
  if (row.tickets.length === 0) {
    return <span className="text-muted">{t("pages.today.tickets.none")}</span>;
  }
  if (row.tickets.some(toSend)) {
    return (
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-warning-text">{t("pages.today.tickets.unsent")}</span>
        <LinkButton to={paths.tickets} size="small">
          <Icon name="send" />
          {t("pages.today.tickets.send")}
        </LinkButton>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-success-text">
      <Icon name="check" />
      {t("pages.today.tickets.sent")}
    </span>
  );
}

/** One machine's 06:00 run: whose account, each slot booked or not with why, its tickets. */
function Machine({ row }: { row: MorningRow }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { machine, run } = row;
  const slots = [...run.slots].sort((a, b) => a.slot.localeCompare(b.slot));
  return (
    <tbody className={TABLE.group}>
      <tr>
        <td className={cn(TABLE.td, "font-semibold whitespace-nowrap")}>
          <Link to={`${paths.history}?run=${run.id}`} className="text-ink">
            {t("pages.ticket.instanceName", { number: machine.place + 1 })}
          </Link>
        </td>
        <td className={TABLE.td}>
          {(run.account ?? run.customer) !== null && (
            <span className="block font-medium">{run.account ?? run.customer}</span>
          )}
          {run.account !== null && run.customer !== null && (
            <span className="block text-xs text-muted">{run.customer}</span>
          )}
        </td>
        <td className={TABLE.td}>
          {run.court !== null && <span className="mb-1 block">{f.court(run.court)}</span>}
          {slots.length === 0 ? (
            <p className="flex items-center gap-2 text-danger-text">
              <Mark ok={false} label={t("pages.today.morning.failed")} />
              {failureReason(t, f, run.error)}
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {slots.map((slot) => (
                <li key={slot.slot} className="flex items-center gap-2">
                  <Mark
                    ok={slot.ok}
                    label={t(slot.ok ? "pages.today.morning.booked" : "pages.today.morning.failed")}
                  />
                  <span className="font-medium">{f.slot(slot.slot)}</span>
                  {!slot.ok && (
                    <span className="text-danger-text">{failureReason(t, f, slot.reason)}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </td>
        <td className={TABLE.td}>
          <Stamp tone={countTone(run.booked, run.total)} size="small">
            {run.booked}/{run.total}
          </Stamp>
        </td>
        <td className={TABLE.td}>
          <Tickets row={row} />
        </td>
      </tr>
    </tbody>
  );
}

/** How the newest 06:00 run went on each machine: this morning's, or the day's before. */
export function Morning() {
  const { t } = useTranslation();
  const f = useFormat();
  const { rows, day } = useMorning();
  const title =
    day === localToday() || day === undefined
      ? t("pages.today.morning.title")
      : t("pages.today.morning.before", { day: f.date(day, "short") });
  return (
    <section aria-labelledby="morning-title" className="flex flex-col gap-3">
      <PartHead id="morning-title" title={title}>
        {rows !== undefined && rows.length > 0 && (
          <LinkButton to={paths.history} size="small" variant="quiet">
            {t("pages.today.morning.history")}
            <Icon name="go" />
          </LinkButton>
        )}
      </PartHead>
      {rows === undefined && <Loading />}
      {rows !== undefined && rows.length === 0 && (
        <p className="text-sm text-muted">{t("pages.today.morning.none")}</p>
      )}
      {rows !== undefined && rows.length > 0 && (
        <div className={TABLE.frame}>
          <table aria-label={title} className={TABLE.table}>
            <thead className={TABLE.head}>
              <tr>
                <th scope="col" className={cn(TABLE.th, "w-24")}>
                  {t("pages.today.column.machine")}
                </th>
                <th scope="col" className={cn(TABLE.th, "w-[20%]")}>
                  {t("pages.today.column.account")}
                </th>
                <th scope="col" className={TABLE.th}>
                  {t("pages.today.column.booking")}
                </th>
                <th scope="col" className={cn(TABLE.th, "w-24")}>
                  {t("pages.today.column.result")}
                </th>
                <th scope="col" className={cn(TABLE.th, "w-48")}>
                  {t("pages.today.column.tickets")}
                </th>
              </tr>
            </thead>
            {rows.map((row) => (
              <Machine key={row.machine.key} row={row} />
            ))}
          </table>
        </div>
      )}
    </section>
  );
}
