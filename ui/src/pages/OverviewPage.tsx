import { useTranslation } from "react-i18next";
import { booking, useOverview, useRuns } from "../api/queries";
import { Alert } from "../components/Alert";
import { LinkButton } from "../components/LinkButton";
import { PageHeader } from "../components/PageHeader";
import { QueryView } from "../components/QueryView";
import { paths } from "../paths";
import { useSetupSteps } from "../useSetupSteps";
import { LiveTicket } from "./home/LiveTicket";
import { Morning } from "./overview/Morning";
import { NextRun } from "./overview/NextRun";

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
      title={t("pages.overview.first.title", { count: left.length })}
      action={
        <LinkButton to={paths.setup} variant="primary" size="small">
          {t("pages.overview.first.action")}
        </LinkButton>
      }
    >
      {t("pages.overview.first.text")}
    </Alert>
  );
}

/**
 * The first page, to look at only: the run as it goes, how the newest 06:00 run went on each
 * machine, slot by slot, then whether the next one will book on each. What to change is changed
 * on the page it belongs to, the Schedule above all.
 */
export function OverviewPage() {
  const { t } = useTranslation();
  const overview = useOverview();
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={t("pages.overview.title")} />
      <FirstSteps />
      <QueryView query={overview}>
        {(data) => (
          <>
            {data.running !== null && booking(data.running.trigger) && (
              <section
                aria-label={t("pages.overview.live.title")}
                className="flex max-w-180 flex-col"
              >
                <LiveTicket runs={data.running.runs} />
              </section>
            )}
            <Morning />
            <NextRun />
          </>
        )}
      </QueryView>
    </div>
  );
}
