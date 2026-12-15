import { useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet } from "react-router";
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
    // The page fills the main area; the section shown takes the height left under the tabs.
    <div className="flex min-h-0 flex-auto flex-col">
      <div className="flex flex-none items-center gap-6 pb-4">
        <h1 className="text-2xl leading-tight font-semibold tracking-tight">{t(title)}</h1>
        {/* The sections as one control, the one shown raised on white. */}
        <nav
          aria-label={t("pages.management.sections")}
          className="flex gap-1 rounded-button bg-tint p-1"
        >
          {sections.map(({ to, title: section }) => (
            <NavLink
              key={to}
              to={to}
              end
              className="flex h-8 items-center rounded-stamp px-3 text-sm font-medium text-muted no-underline hover:text-ink aria-[current=page]:bg-paper aria-[current=page]:text-ink aria-[current=page]:shadow-card"
            >
              {t(section)}
            </NavLink>
          ))}
        </nav>
      </div>
      <div className="flex min-h-0 flex-auto flex-col">
        <Outlet context={state} />
      </div>
    </div>
  );
}
