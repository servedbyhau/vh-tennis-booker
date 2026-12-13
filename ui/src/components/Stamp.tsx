import type { ReactNode } from "react";
import { Icon } from "./Icon";
import styles from "./Stamp.module.css";
import { TONE_ICONS } from "./toneIcons";
import type { StatusTone } from "./tone";

interface StampProps {
  /** The status it stamps (docs/design.md, "Colour"); success by default. */
  tone?: StatusTone;
  /** `small` for the rows of a list, such as the History. */
  size?: "normal" | "small";
  children: ReactNode;
}

/**
 * An upright rubber stamp on a result, such as "Đã đặt 2/2" or "Đặt được 1/2": the paper
 * ticket's own status badge. Its icon and words carry the status, never its colour alone.
 */
export function Stamp({ tone = "success", size = "normal", children }: StampProps) {
  const classes = [styles.stamp, styles[tone], size === "small" && styles.small].filter(Boolean);
  return (
    <span className={classes.join(" ")}>
      <Icon name={TONE_ICONS[tone]} />
      {children}
    </span>
  );
}
