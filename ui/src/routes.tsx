import type { RouteObject } from "react-router";
import { App } from "./App";
import { Redirect } from "./components/Redirect";
import { ErrorPage } from "./pages/ErrorPage";
import { CustomersTab } from "./pages/management/CustomersTab";
import { HistoryTab } from "./pages/management/HistoryTab";
import { QuotaTab } from "./pages/management/QuotaTab";
import { StatsTab } from "./pages/management/StatsTab";
import { TicketsTab } from "./pages/management/TicketsTab";
import { NotFoundPage } from "./pages/NotFoundPage";
import { SchedulePage } from "./pages/SchedulePage";
import { SectionsPage } from "./pages/SectionsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SetupPage } from "./pages/SetupPage";
import { OverviewPage } from "./pages/OverviewPage";
import { OLD_PATHS, paths } from "./paths";

/** The sections of "Vé và khách", one address each. */
const TICKET_SECTIONS = [
  { to: paths.tickets, title: "pages.tickets.title" },
  { to: paths.customers, title: "pages.customers.title" },
  { to: paths.quota, title: "pages.quota.title" },
] as const;

/** The sections of "Lịch sử". */
const HISTORY_SECTIONS = [
  { to: paths.history, title: "pages.history.runsTitle" },
  { to: paths.stats, title: "pages.stats.title" },
] as const;

/** Every screen under the app's layout; shared by the browser router and the tests. */
export const routes: RouteObject[] = [
  {
    path: paths.overview,
    element: <App />,
    errorElement: <ErrorPage />,
    children: [
      { index: true, element: <OverviewPage /> },
      { path: paths.schedule, element: <SchedulePage /> },
      {
        element: <SectionsPage title="nav.tickets" sections={TICKET_SECTIONS} />,
        children: [
          { path: paths.tickets, element: <TicketsTab /> },
          { path: paths.customers, element: <CustomersTab /> },
          { path: paths.quota, element: <QuotaTab /> },
        ],
      },
      {
        element: <SectionsPage title="nav.history" sections={HISTORY_SECTIONS} />,
        children: [
          { path: paths.history, element: <HistoryTab /> },
          { path: paths.stats, element: <StatsTab /> },
        ],
      },
      { path: paths.settings, element: <SettingsPage /> },
      { path: paths.setup, element: <SetupPage /> },
      ...OLD_PATHS.map(([path, to]) => ({ path, element: <Redirect to={to} /> })),
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];
