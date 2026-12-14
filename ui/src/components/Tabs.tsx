import {
  Tab as AriaTab,
  TabList as AriaTabList,
  TabPanel as AriaTabPanel,
  Tabs as AriaTabs,
  type TabListProps,
  type TabPanelProps,
  type TabProps,
  type TabsProps,
} from "react-aria-components";

/**
 * Parts of one screen shown one at a time, such as "Danh sách" and "Tuần" of the tickets:
 * arrow keys move between tabs, Tab goes into the part shown. For pages, use the navigation;
 * for a choice that changes what a list shows, a SegmentedControl.
 */
export function Tabs(props: Omit<TabsProps, "className">) {
  return <AriaTabs {...props} className="flex flex-col gap-4" />;
}

/** The row of tabs; name it with `aria-label`. */
export function TabList<T extends object>(props: Omit<TabListProps<T>, "className">) {
  return <AriaTabList {...props} className="flex gap-5 border-b border-hairline" />;
}

/** One tab, the blue line under it while chosen. */
export function Tab(props: Omit<TabProps, "className">) {
  return (
    <AriaTab
      {...props}
      className="-mb-px inline-flex min-h-11 cursor-pointer items-center gap-2 border-b-2 border-transparent text-sm font-medium text-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 selected:border-stamp selected:text-ink"
    />
  );
}

/** What one tab shows. */
export function TabPanel(props: Omit<TabPanelProps, "className">) {
  return (
    <AriaTabPanel
      {...props}
      className="outline-none focus-visible:outline-2 focus-visible:outline-stamp"
    />
  );
}
