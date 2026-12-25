import type { RouteObject } from "react-router";
import { App } from "./App";
import { Redirect } from "./components/Redirect";
import { ErrorPage } from "./pages/ErrorPage";
import { CustomersPage } from "./pages/management/CustomersPage";
import { HistoryTab } from "./pages/management/HistoryTab";
import { QuotaPage } from "./pages/management/QuotaPage";
import { StatsTab } from "./pages/management/StatsTab";
import { TicketsPage } from "./pages/management/TicketsPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { SchedulePage } from "./pages/SchedulePage";
import { SectionsPage } from "./pages/SectionsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { SetupPage } from "./pages/SetupPage";
import { OverviewPage } from "./pages/OverviewPage";
import { OLD_PATHS, paths } from "./paths";

/** The sections of "Lịch sử", one address each. */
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
      { path: paths.tickets, element: <TicketsPage /> },
      { path: paths.customers, element: <CustomersPage /> },
      { path: paths.quota, element: <QuotaPage /> },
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
