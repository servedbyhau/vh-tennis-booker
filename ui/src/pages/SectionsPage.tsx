import { useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet } from "react-router";
import styles from "./SectionsPage.module.css";
import type { ManagementState } from "./management/state";

interface Section {
  to: string;
  /** The section's name in the language files. */
  title:
    | "pages.tickets.title"
    | "pages.customers.title"
    | "pages.quota.title"
    | "pages.history.runsTitle"
    | "pages.stats.title";
}

interface SectionsPageProps {
  /** The page's name in the language files: "nav.tickets". */
  title: "nav.tickets" | "nav.history";
  sections: readonly Section[];
}

/**
 * A page of a few sections, each at an address of its own, named on a row of tabs under its
 * title: "Vé và khách" (tickets, customers, quota) and "Lịch sử" (runs, statistics). What the
 * sections share (the customer shown, whether dry runs show) is kept while another shows.
 */
export function SectionsPage({ title, sections }: SectionsPageProps) {
  const { t } = useTranslation();
  const [withDry, setWithDry] = useState(false);
  const [customer, setCustomer] = useState<string | null>(null);
  const state: ManagementState = {
    withDry,
    onWithDry: setWithDry,
    customer,
    onCustomer: setCustomer,
  };
  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <h1 className={styles.title}>{t(title)}</h1>
        <nav aria-label={t("pages.management.sections")} className={styles.tabs}>
          {sections.map(({ to, title: section }) => (
            <NavLink key={to} to={to} end className={styles.tab}>
              {t(section)}
            </NavLink>
          ))}
        </nav>
      </div>
      <div className={styles.body}>
        <Outlet context={state} />
      </div>
    </div>
  );
}
