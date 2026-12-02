import type { ReactNode } from "react";
import styles from "./Chip.module.css";

interface ChipProps {
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
}

/**
 * A choice that filters what a list shows, such as a month or a sport: nothing is saved. The
 * chosen one looks as every chosen choice does, an ink edge, a tint and a tick.
 */
export function Chip({ pressed, onClick, children }: ChipProps) {
  return (
    <button type="button" aria-pressed={pressed} className={styles.chip} onClick={onClick}>
      {children}
    </button>
  );
}
