import { cn } from "../cn";
import { Icon } from "./Icon";
import { TONE_CLASSES, type StatusTone } from "./tone";
import { TONE_ICONS } from "./toneIcons";

/** A state as its icon in its colour; `label` says it to screen readers, `why` on hover. */
export function Mark({ tone, label, why }: { tone: StatusTone; label: string; why?: string }) {
  return (
    <span
      role="img"
      aria-label={why ? `${label}: ${why}` : label}
      title={why || label}
      className={cn("inline-flex flex-none", TONE_CLASSES[tone].text)}
    >
      <Icon name={TONE_ICONS[tone]} />
    </span>
  );
}
