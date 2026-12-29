import { useTranslation } from "react-i18next";
import { Outlet, useMatch } from "react-router";
import { MonthProvider } from "./components/MonthProvider";
import { Sidebar } from "./components/Sidebar";
import { cn } from "./cn";
import { paths } from "./paths";

/** The pages whose list (and detail) scroll on their own, filling the window. */
const FILLED = [paths.tickets, paths.customers, paths.quota, `${paths.history}/*`] as const;

/**
 * Lay out every screen: the side bar on the left, the current screen beside it, at most 1360
 * wide (a window narrower than the minimum scrolls sideways). The pages of a list beside its
 * detail, or over a bar at its foot, fill the window's height, each part scrolling on its own.
 */
export function App() {
  const { t } = useTranslation();
  const tickets = useMatch(FILLED[0]) !== null;
  const customers = useMatch(FILLED[1]) !== null;
  const quota = useMatch(FILLED[2]) !== null;
  const history = useMatch(FILLED[3]) !== null;
  const fill = tickets || customers || quota || history;
  return (
    <div className="flex min-w-(--app-min-width) items-start">
      {/* Out of sight until the first Tab, then the first thing keyboard users can follow. */}
      <a
        className="absolute top-3 left-4 z-10 -translate-y-[200%] rounded-control bg-ink px-4 py-2 font-semibold text-on-ink focus:translate-y-0 focus:text-on-ink"
        href="#main"
      >
        {t("app.skipToContent")}
      </a>
      <Sidebar />
      <main
        id="main"
        tabIndex={-1}
        className={cn(
          // The skip link moves focus here; the area is not a control, so it shows no ring.
          "mx-auto flex w-full max-w-(--app-width) min-w-0 flex-col gap-8 px-8 pt-7 pb-10 focus:outline-none",
          fill && "h-screen min-h-(--app-min-height) gap-0 pb-6",
        )}
      >
        <MonthProvider>
          <Outlet />
        </MonthProvider>
      </main>
    </div>
  );
}
