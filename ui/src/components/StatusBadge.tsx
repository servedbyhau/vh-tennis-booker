import type { ReactNode } from "react";
import { cn } from "../cn";
import { Icon } from "./Icon";
import { TONE_ICONS } from "./toneIcons";
import { TONE_CLASSES, type StatusTone } from "./tone";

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
  const { text, bg } = TONE_CLASSES[tone];
  return (
    <span
      data-tone={tone}
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-pill px-2 text-xs leading-tight font-medium whitespace-nowrap",
        text,
        bg,
      )}
    >
      <Icon name={TONE_ICONS[tone]} />
      {children}
    </span>
  );
}
