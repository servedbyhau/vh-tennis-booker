import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useOverview } from "../../api/queries";
import { machinePath } from "../../blockers";
import { cn } from "../../cn";
import { Alert } from "../../components/Alert";
import { Icon } from "../../components/Icon";
import { LinkButton } from "../../components/LinkButton";
import { Loading } from "../../components/States";
import { StatusBadge } from "../../components/StatusBadge";
import { TABLE } from "../../components/table";
import { TONE_CLASSES } from "../../components/tone";
import { TONE_ICONS } from "../../components/toneIcons";
import { localToday } from "../../format";
import { paths } from "../../paths";
import { useFormat } from "../../useFormat";
import { useNow } from "../../useNow";
import { BlockerFix } from "./BlockerFix";
import { type NextRow, useNextRun } from "./model";
import { PartHead } from "./PartHead";

/** A machine of the next run: its account, court and slots, its state, then each problem. */
function Machine({ row, playDate }: { row: NextRow; playDate: string }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { machine, booking, attached } = row.facts;
  const slots = [...(booking?.slots ?? [])].sort();
  const dropped = row.tone === "danger" || row.tone === "neutral";
  const state =
    row.tone === "neutral"
      ? t("pages.today.next.skip", { day: f.date(playDate, "short") })
      : t(
          row.tone === "danger"
            ? "pages.today.state.blocked"
            : row.tone === "warning"
              ? "pages.today.state.check"
              : "pages.today.state.ready",
        );
  return (
    <tbody className={TABLE.group}>
      <tr>
        <td className={cn(TABLE.td, "font-semibold whitespace-nowrap")}>
          <Link to={machinePath(machine.place)} className="text-ink">
            {t("pages.ticket.instanceName", { number: machine.place + 1 })}
          </Link>
        </td>
        <td className={TABLE.td}>
          {attached === null ? (
            <span className="text-muted">{t("pages.today.mumuAccount")}</span>
          ) : (
            <>
              <span className="block font-medium">
                {attached.account.label || attached.customer.name}
              </span>
              {attached.account.label !== "" && (
                <span className="block text-xs text-muted">{attached.customer.name}</span>
              )}
            </>
          )}
        </td>
        <td className={TABLE.td}>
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
        </td>
        <td className={TABLE.td}>
          <StatusBadge tone={row.tone}>{state}</StatusBadge>
        </td>
      </tr>
      {row.blockers.map((blocker) => (
        <tr key={blocker.id} className={TONE_CLASSES[blocker.tone].bg}>
          <td colSpan={4} className="px-5 py-2.5">
            <div className="flex items-center gap-3">
              <p
                title={blocker.text}
                className={cn(
                  "flex min-w-0 items-center gap-2 font-medium",
                  TONE_CLASSES[blocker.tone].text,
                )}
              >
                <Icon name={TONE_ICONS[blocker.tone]} />
                {blocker.brief}
              </p>
              <span className="ml-auto">
                <BlockerFix fix={blocker.fix} />
              </span>
            </div>
          </td>
        </tr>
      ))}
    </tbody>
  );
}

/**
 * Whether the next 06:00 run will book: what stops the whole PC, then each machine switched on
 * with its account, what it books and its state, what stops it beside its fix.
 */
export function NextRun() {
  const { t } = useTranslation();
  const f = useFormat();
  const now = useNow();
  const overview = useOverview();
  const { rows, shared } = useNextRun();
  const schedule = overview.data?.schedule;
  if (schedule === undefined) {
    return null;
  }
  return (
    <section aria-labelledby="next-title" className="flex flex-col gap-3">
      <PartHead
        id="next-title"
        title={t("pages.today.next.title", {
          time: f.time(schedule.next_start),
          when: f.when(schedule.next_start, localToday(now)),
        })}
      >
        <LinkButton to={paths.schedule} size="small">
          <Icon name="edit" />
          {t("pages.today.editSchedule")}
        </LinkButton>
      </PartHead>
      {shared.map((blocker) => (
        <Alert
          key={blocker.id}
          tone={blocker.tone}
          title={blocker.text}
          action={<BlockerFix fix={blocker.fix} />}
        />
      ))}
      {rows === undefined ? (
        <Loading />
      ) : (
        <div className={TABLE.frame}>
          <table aria-label={t("pages.board.machinesTitle")} className={TABLE.table}>
            <thead className={TABLE.head}>
              <tr>
                <th scope="col" className={cn(TABLE.th, "w-24")}>
                  {t("pages.today.column.machine")}
                </th>
                <th scope="col" className={cn(TABLE.th, "w-[24%]")}>
                  {t("pages.today.column.account")}
                </th>
                <th scope="col" className={TABLE.th}>
                  {t("pages.today.column.booking")}
                </th>
                <th scope="col" className={cn(TABLE.th, "w-44")}>
                  {t("pages.today.column.state")}
                </th>
              </tr>
            </thead>
            {rows.map((row) => (
              <Machine key={row.facts.machine.key} row={row} playDate={schedule.next_play_date} />
            ))}
          </table>
        </div>
      )}
    </section>
  );
}
