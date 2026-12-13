import type { ReactNode } from "react";
import { Icon } from "./Icon";
import styles from "./StatusBadge.module.css";
import { TONE_ICONS } from "./toneIcons";
import type { StatusTone } from "./tone";

interface StatusBadgeProps {
  tone: StatusTone;
  /** The status in words: "Sẵn sàng", "Thiếu tài khoản". */
  children: ReactNode;
}

/**
 * A status in a pill: its icon, its words, its colour. For the state of a thing on a screen,
 * such as a machine; a result on a ticket or a run is a Stamp.
 */
export function StatusBadge({ tone, children }: StatusBadgeProps) {
  return (
    <span className={`${styles.badge} ${styles[tone]}`}>
      <Icon name={TONE_ICONS[tone]} />
      {children}
    </span>
  );
}
