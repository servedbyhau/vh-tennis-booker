import { type ReactNode, useState } from "react";
import { MonthContext, thisMonth } from "../months";

/** Keep the month the pages show while another page shows; this month at first. */
export function MonthProvider({ children }: { children: ReactNode }) {
  const state = useState(() => thisMonth());
  return <MonthContext.Provider value={state}>{children}</MonthContext.Provider>;
}
