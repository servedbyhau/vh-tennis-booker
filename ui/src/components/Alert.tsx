import type { ReactNode } from "react";
import { cn } from "../cn";
import { Icon } from "./Icon";
import { TONE_ICONS } from "./toneIcons";
import { TONE_CLASSES, type StatusTone } from "./tone";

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

/**
 * A message to act on: what happened, why, and the button that fixes it. The tint, edge and
 * icon carry the colour; the words stay ink, readable on every tint.
 */
export function Alert({ tone, title, children, action, role }: AlertProps) {
  const { text, bg, border } = TONE_CLASSES[tone];
  return (
    <div
      role={role}
      data-tone={tone}
      className={cn("flex items-start gap-3 rounded-card border px-4 py-3 text-ink", bg, border)}
    >
      <span className={cn("shrink-0 pt-0.5 text-md", text)}>
        <Icon name={TONE_ICONS[tone]} />
      </span>
      <div className="flex min-w-0 flex-auto flex-col gap-0.5">
        <p className="text-sm font-semibold">{title}</p>
        {children !== undefined && <div className="text-sm text-muted">{children}</div>}
      </div>
      {action !== undefined && <div className="shrink-0 self-center">{action}</div>}
    </div>
  );
}
