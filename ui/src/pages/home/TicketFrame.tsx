import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../../cn";

const styles = {
  ticket: "flex flex-[1_0_auto] flex-col overflow-hidden rounded-card bg-paper shadow-card",
  contained: "min-h-0 flex-[1_1_auto]",
  top: "flex flex-none flex-col gap-2 px-6 pt-5 pb-5",
  rule: "flex-none border-t border-hairline",
  bottom: "flex min-h-0 flex-auto flex-col gap-5 px-6 pt-5",
} as const;

interface TicketFrameProps extends HTMLAttributes<HTMLElement> {
  /** Above everything: the machines, when several book. */
  tabs?: ReactNode;
  /** Above the perforation: the start time, or the slot being booked. */
  top: ReactNode;
  /** Below it: the choices, or the steps of the run. */
  children: ReactNode;
  /**
   * Keep the ticket within its column, a part of its lower half scrolling inside (the
   * choices, the steps of a run), so it keeps its four rounded corners; else the ticket
   * grows to its content and the column scrolls.
   */
  contained?: boolean;
}

/**
 * A card as tall as its column: the machines' tabs if any, a top part, a rule, then the rest.
 */
export function TicketFrame({
  tabs,
  top,
  children,
  contained = false,
  ...props
}: TicketFrameProps) {
  return (
    <section className={cn(styles.ticket, contained && styles.contained)} {...props}>
      {tabs}
      <div className={styles.top}>{top}</div>
      <div aria-hidden="true" className={styles.rule} />
      <div className={styles.bottom}>{children}</div>
    </section>
  );
}
