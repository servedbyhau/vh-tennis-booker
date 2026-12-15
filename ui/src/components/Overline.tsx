import type { ReactNode } from "react";

interface OverlineProps {
  /** `h2` when it names a section, `dt` above a value, `p` or `span` otherwise. */
  as?: "p" | "h2" | "h4" | "dt" | "span";
  id?: string;
  children: ReactNode;
}

/** The classes of the small label above a value or over a section, for markup of a page's own. */
export const OVERLINE = "m-0 font-sans text-xs font-medium text-muted";

/** The small label above a value ("Ngày chơi") or over a section, in sentence case. */
export function Overline({ as: Element = "p", id, children }: OverlineProps) {
  return (
    <Element id={id} className={OVERLINE}>
      {children}
    </Element>
  );
}
