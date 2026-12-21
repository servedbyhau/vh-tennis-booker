import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import { useOverview } from "../api/queries";
import { useBlockers } from "../blockers";
import { paths } from "../paths";
import { Icon, type IconName } from "./Icon";
import { RunningStatus } from "./RunningStatus";
import { UpdateButton } from "./UpdateButton";

/** The pages, by the task each is for, in the order of a day. */
const PAGES = [
  { to: paths.overview, title: "nav.overview", icon: "overview", within: [] },
  { to: paths.schedule, title: "nav.schedule", icon: "alarm", within: [] },
  {
    to: paths.tickets,
    title: "nav.tickets",
    icon: "ticket",
    within: [paths.customers, paths.quota],
  },
  { to: paths.history, title: "nav.history", icon: "history", within: [paths.stats] },
  { to: paths.settings, title: "nav.settings", icon: "settings", within: [paths.setup] },
] as const satisfies readonly {
  to: string;
  title: string;
  icon: IconName;
  within: readonly string[];
}[];

/** Tell whether `pathname` is page `to` or one of its sections `within`. */
function isOn(pathname: string, to: string, within: readonly string[]): boolean {
  return pathname === to || within.includes(pathname);
}

/**
 * The bar on the left of every page: the app's name, the pages (Overview with a red count of what
 * stops the next 06:00 run), then at its foot the run going on and the update button (in the
 * desktop window, when a newer version is out). In a window narrower than 1280 it keeps only the
 * icons; the words stay for screen readers and in the tooltips. The language and the version are
 * in the Settings. It is the page's banner landmark.
 */
export function Sidebar() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const overview = useOverview();
  const { blockers } = useBlockers();
  const stopping = blockers.filter(({ tone }) => tone === "danger").length;
  return (
    <header className="sticky top-0 flex h-screen w-60 flex-none flex-col gap-6 border-r border-hairline bg-paper px-3 py-5 max-xl:w-16 max-xl:px-2">
      <span className="flex items-center gap-2.5 px-2 max-xl:justify-center max-xl:px-0">
        <span
          aria-hidden="true"
          className="grid size-8 flex-none place-items-center rounded-button bg-stamp text-sm font-bold text-on-ink"
        >
          CB
        </span>
        <span className="text-md font-semibold tracking-tight max-xl:sr-only">Court Booker</span>
      </span>
      <nav aria-label={t("nav.label")}>
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {PAGES.map(({ to, title, icon, within }) => (
            <li key={to}>
              <Link
                to={to}
                title={t(title)}
                aria-current={isOn(pathname, to, within) ? "page" : undefined}
                className="relative flex h-10 items-center gap-3 rounded-button px-3 text-sm font-medium text-muted no-underline hover:bg-tint hover:text-ink aria-[current=page]:bg-highlight-soft aria-[current=page]:font-semibold aria-[current=page]:text-info-text max-xl:justify-center max-xl:px-0"
              >
                <Icon name={icon} />
                <span className="truncate max-xl:sr-only">{t(title)}</span>
                {to === paths.overview && stopping > 0 && (
                  <>
                    <span
                      aria-hidden="true"
                      className="ml-auto grid h-5 min-w-5 place-items-center rounded-pill bg-danger-text px-1.5 text-xs font-semibold text-on-ink max-xl:absolute max-xl:top-0.5 max-xl:right-1 max-xl:ml-0"
                    >
                      {stopping}
                    </span>
                    <span className="sr-only">{t("nav.blocking", { count: stopping })}</span>
                  </>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-auto flex flex-col gap-3 empty:hidden">
        {overview.data?.running != null && (
          <RunningStatus
            running={overview.data.running}
            startAt={overview.data.schedule.start_at}
          />
        )}
        <UpdateButton />
      </div>
    </header>
  );
}
