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
import styles from "./Tabs.module.css";

/**
 * Parts of one screen shown one at a time, such as "Danh sách" and "Tuần" of the tickets:
 * arrow keys move between tabs, Tab goes into the part shown. For pages, use the navigation;
 * for a choice that changes what a list shows, a SegmentedControl.
 */
export function Tabs(props: Omit<TabsProps, "className">) {
  return <AriaTabs {...props} className={styles.tabs} />;
}

/** The row of tabs; name it with `aria-label`. */
export function TabList<T extends object>(props: Omit<TabListProps<T>, "className">) {
  return <AriaTabList {...props} className={styles.list} />;
}

/** One tab, the ink line under it while chosen. */
export function Tab(props: Omit<TabProps, "className">) {
  return <AriaTab {...props} className={styles.tab} />;
}

/** What one tab shows. */
export function TabPanel(props: Omit<TabPanelProps, "className">) {
  return <AriaTabPanel {...props} className={styles.panel} />;
}
