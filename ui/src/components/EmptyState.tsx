import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import styles from "./EmptyState.module.css";

interface EmptyStateProps {
  /** What there is none of: "Chưa có vé nào". */
  title: ReactNode;
  /** One sentence: why, or how there will be some. */
  description?: ReactNode;
  icon?: IconName;
  /** The one button that makes some, when the user can. */
  action?: ReactNode;
}

/** Say there is nothing to show yet, the same way on every screen, with what to do about it. */
export function EmptyState({ title, description, icon = "info", action }: EmptyStateProps) {
  return (
    <div className={styles.empty}>
      <span className={styles.icon}>
        <Icon name={icon} />
      </span>
      <p className={styles.title}>{title}</p>
      {description !== undefined && <p className={styles.description}>{description}</p>}
      {action !== undefined && <div className={styles.action}>{action}</div>}
    </div>
  );
}
