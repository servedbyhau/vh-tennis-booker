import type { IconName } from "./Icon";
import type { StatusTone } from "./tone";

/** The icon that goes with each status, so it is never told by colour alone. */
export const TONE_ICONS: Record<StatusTone, IconName> = {
  success: "check",
  warning: "warn",
  danger: "failed",
  info: "info",
  neutral: "minus",
};
