import { useTranslation } from "react-i18next";
import { booking, useOverview, useRuns } from "../api/queries";
import { Alert } from "../components/Alert";
import { LinkButton } from "../components/LinkButton";
import { PageHeader } from "../components/PageHeader";
import { QueryView } from "../components/QueryView";
import { localToday } from "../format";
import { paths } from "../paths";
import { useFormat } from "../useFormat";
import { useSetupSteps } from "../useSetupSteps";
import { LiveTicket } from "./home/LiveTicket";
import { Morning } from "./today/Morning";
import { NextRun } from "./today/NextRun";
import { Summary } from "./today/Summary";

/** On a new PC, before any run: the setup steps left, one button to go on with them. */
function FirstSteps() {
  const { t } = useTranslation();
  const { left } = useSetupSteps(true);
  const runs = useRuns({ limit: 1 });
  if (left === null || left.length === 0 || runs.data === undefined || runs.data.length > 0) {
    return null;
  }
  return (
    <Alert
      tone="info"
      title={t("pages.today.first.title", { count: left.length })}
      action={
        <LinkButton to={paths.setup} variant="primary" size="small">
          {t("pages.today.first.action")}
        </LinkButton>
      }
    >
      {t("pages.today.first.text")}
    </Alert>
  );
}

/**
 * The first page: the run as it goes, two figures at a glance (the next 06:00 run, the newest
 * one), then a table of each: whether the next run will book on each machine and what to fix if
 * not, and how the newest went, slot by slot, with its tickets.
 */
export function TodayPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const overview = useOverview();
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t("pages.today.title")} description={f.date(localToday())} />
      <FirstSteps />
      <QueryView query={overview}>
        {(data) => (
          <>
            {data.running !== null && booking(data.running.trigger) && (
              <section aria-label={t("pages.today.live")} className="flex max-w-180 flex-col">
                <LiveTicket runs={data.running.runs} />
              </section>
            )}
            <Summary />
            <NextRun />
            <Morning />
          </>
        )}
      </QueryView>
    </div>
  );
}
