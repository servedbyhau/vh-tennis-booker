import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import { useOverview } from "../api/queries";
import { useBlockers } from "../blockers";
import { paths } from "../paths";
import { RunningStatus } from "./RunningStatus";
import styles from "./SiteHeader.module.css";
import { UpdateButton } from "./UpdateButton";

/** The pages, by the task each is for, in the order of a day. */
const PAGES = [
  { to: paths.today, title: "nav.today", within: [] },
  { to: paths.schedule, title: "nav.schedule", within: [] },
  { to: paths.tickets, title: "nav.tickets", within: [paths.customers, paths.quota] },
  { to: paths.history, title: "nav.history", within: [paths.stats] },
  { to: paths.settings, title: "nav.settings", within: [paths.setup] },
] as const;

/** Tell whether `pathname` is page `to` or one of its sections `within`. */
function isOn(pathname: string, to: string, within: readonly string[]): boolean {
  return pathname === to || within.includes(pathname);
}

/**
 * Show the app's name, the pages (Today with a red count of what stops the next 06:00 run),
 * the run going on, and the update button (in the desktop window, when a newer version is out).
 * The language and the version are in the Settings.
 */
export function SiteHeader() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const overview = useOverview();
  const { blockers } = useBlockers();
  const stopping = blockers.filter(({ tone }) => tone === "danger").length;
  return (
    <header className={styles.header}>
      <span className={styles.brand}>
        court booker
        <span className={styles.dot} aria-hidden="true">
          .
        </span>
      </span>
      <nav aria-label={t("nav.label")} className={styles.nav}>
        {PAGES.map(({ to, title, within }) => (
          <Link
            key={to}
            to={to}
            aria-current={isOn(pathname, to, within) ? "page" : undefined}
            className={styles.link}
          >
            {t(title)}
            {to === paths.today && stopping > 0 && (
              <>
                <span aria-hidden="true" className={styles.badge}>
                  {stopping}
                </span>
                <span className="visually-hidden">{t("nav.blocking", { count: stopping })}</span>
              </>
            )}
          </Link>
        ))}
      </nav>
      <div className={styles.end}>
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
