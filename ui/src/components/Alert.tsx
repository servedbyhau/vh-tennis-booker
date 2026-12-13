import type { ReactNode } from "react";
import { Icon } from "./Icon";
import styles from "./Alert.module.css";
import { TONE_ICONS } from "./toneIcons";
import type { StatusTone } from "./tone";

interface AlertProps {
  tone: StatusTone;
  /** What happened, in a few words: "Máy 2 chưa có tài khoản". */
  title: ReactNode;
  /** Why, or what it means, in one sentence. */
  children?: ReactNode;
  /** The fix, right beside it: one Button, the action that solves it. */
  action?: ReactNode;
  /**
   * `alert` interrupts a screen reader at once, for what just went wrong; `status` waits for a
   * pause, for a result that just came. Leave it out for an alert that is there on arrival.
   */
  role?: "alert" | "status";
}

/** A message to act on: what happened, why, and the button that fixes it. */
export function Alert({ tone, title, children, action, role }: AlertProps) {
  return (
    <div role={role} className={`${styles.alert} ${styles[tone]}`}>
      <span className={styles.icon}>
        <Icon name={TONE_ICONS[tone]} />
      </span>
      <div className={styles.text}>
        <p className={styles.title}>{title}</p>
        {children !== undefined && <div className={styles.description}>{children}</div>}
      </div>
      {action !== undefined && <div className={styles.action}>{action}</div>}
    </div>
  );
}
