import { useTranslation } from "react-i18next";
import { Outlet, useMatch } from "react-router";
import styles from "./App.module.css";
import { SiteHeader } from "./components/SiteHeader";
import { paths } from "./paths";

/** The pages whose list and detail scroll on their own, filling the window. */
const FILLED = [paths.tickets, paths.customers, paths.quota, `${paths.history}/*`] as const;

/**
 * Lay out every screen: the header, then the current screen in the main area, one width for
 * all (a narrower window than the minimum scrolls sideways). The pages of a list beside its
 * detail fill the window's height.
 */
export function App() {
  const { t } = useTranslation();
  const tickets = useMatch(FILLED[0]) !== null;
  const customers = useMatch(FILLED[1]) !== null;
  const quota = useMatch(FILLED[2]) !== null;
  const history = useMatch(FILLED[3]) !== null;
  const fill = tickets || customers || quota || history;
  return (
    <div className={fill ? `${styles.page} ${styles.fill}` : styles.page}>
      <a className={styles.skipLink} href="#main">
        {t("app.skipToContent")}
      </a>
      <SiteHeader />
      <main id="main" tabIndex={-1} className={styles.main}>
        <Outlet />
      </main>
    </div>
  );
}
