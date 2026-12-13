import type { ReactNode } from "react";
import { Switch as AriaSwitch, type SwitchProps as AriaSwitchProps } from "react-aria-components";
import styles from "./Switch.module.css";

interface SwitchProps extends Omit<AriaSwitchProps, "className" | "style" | "children"> {
  /**
   * What it turns on and off, shown beside it: "Tự đặt lúc 06:00". Leave it out only where
   * the row around shows those words, and give the same words as `aria-label`.
   */
  children?: ReactNode;
  /** A line under the words: what being on does. */
  description?: ReactNode;
}

/**
 * An on/off switch for a setting that applies at once, such as the daily booking: a track
 * with a knob, at the right and blue while on. Its words are always shown.
 */
export function Switch({ children, description, ...props }: SwitchProps) {
  return (
    <AriaSwitch {...props} className={styles.switch}>
      {children !== undefined && (
        <span className={styles.words}>
          <span className={styles.label}>{children}</span>
          {description !== undefined && <span className={styles.description}>{description}</span>}
        </span>
      )}
      <span aria-hidden="true" className={styles.track}>
        <span className={styles.knob} />
      </span>
    </AriaSwitch>
  );
}
