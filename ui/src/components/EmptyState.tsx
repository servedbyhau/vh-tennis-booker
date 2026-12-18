import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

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
    <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
      <span className="mb-1 grid size-10 place-items-center rounded-pill bg-tint text-lg text-muted">
        <Icon name={icon} />
      </span>
      <p className="text-md font-semibold">{title}</p>
      {description !== undefined && (
        <p className="max-w-[44ch] text-sm text-muted">{description}</p>
      )}
      {action !== undefined && <div className="mt-2">{action}</div>}
    </div>
  );
}
