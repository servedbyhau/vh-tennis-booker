import type { ReactNode } from "react";
import { cn } from "../cn";
import { Icon } from "./Icon";
import { TONE_ICONS } from "./toneIcons";
import { TONE_CLASSES, type StatusTone } from "./tone";

interface StampProps {
  /** The status it marks (docs/design.md, "Colour"); success by default. */
  tone?: StatusTone;
  /** `small` for the rows of a list, such as the History. */
  size?: "normal" | "small";
  children: ReactNode;
}

/**
 * The result of a run or a ticket, such as "Đã đặt 2/2" or "Đặt được 1/2": a tinted label with
 * an edge of its colour. Its icon and words carry the status, never its colour alone.
 */
export function Stamp({ tone = "success", size = "normal", children }: StampProps) {
  const { text, bg, border } = TONE_CLASSES[tone];
  return (
    <span
      data-tone={tone}
      data-size={size}
      className={cn(
        "inline-flex items-center gap-1 rounded-stamp border leading-tight font-semibold whitespace-nowrap",
        size === "small" ? "px-1.5 py-px text-xs" : "px-2.5 py-1 text-sm",
        text,
        bg,
        border,
      )}
    >
      <Icon name={TONE_ICONS[tone]} />
      {children}
    </span>
  );
}
