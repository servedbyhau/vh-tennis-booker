import { cn } from "../../cn";
import { Icon } from "../../components/Icon";
import styles from "./AccountMark.module.css";
import { initialsOf } from "./initials";

/** An account's mark: its name's initials in a round tint, or a key while it has no name. */
export function AccountMark({ label, className }: { label: string; className?: string }) {
  const initials = initialsOf(label);
  return (
    <span
      className={cn(styles.mark, initials.length > 2 && styles.long, className)}
      aria-hidden="true"
    >
      {initials === "" ? <Icon name="key" /> : initials}
    </span>
  );
}
