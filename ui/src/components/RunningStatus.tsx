import { useTranslation } from "react-i18next";
import type { Running } from "../api/types";

const TRIGGERS = [
  "scheduled",
  "dry_run",
  "manual",
  "setup",
  "cancel",
  "quota",
  "new_machine",
  "install_app",
] as const;

/**
 * What runs while a run holds the emulator, at the foot of the side bar, in the blue of what goes
 * on now. Screen readers hear it once, when it appears. In the narrow side bar only its light
 * shows; the words stay for screen readers and in the tooltip.
 */
export function RunningStatus({ running, startAt }: { running: Running; startAt: string }) {
  const { t } = useTranslation();
  const trigger = TRIGGERS.find((known) => known === running.trigger) ?? "other";
  const text = t(`pages.overview.live.banner.${trigger}`, { start: startAt });
  return (
    <p
      role="status"
      title={text}
      className="flex items-center gap-2 rounded-button border border-info-border bg-info-bg px-3 py-2 text-sm font-medium text-info-text max-xl:justify-center max-xl:px-0"
    >
      {/* It does not blink, so it never distracts or re-renders. */}
      <span aria-hidden="true" className="size-2.5 flex-none rounded-full bg-info-border" />
      <span className="min-w-0 max-xl:sr-only">{text}</span>
    </p>
  );
}
