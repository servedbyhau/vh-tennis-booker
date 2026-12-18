import type { ReactNode } from "react";
import { Switch as AriaSwitch, type SwitchProps as AriaSwitchProps } from "react-aria-components";

interface SwitchProps extends Omit<AriaSwitchProps, "className" | "style" | "children"> {
  /**
   * What it turns on and off, shown beside it: "Tự đặt lúc 06:00". Leave it out only where
   * the row around shows those words, and give the same words as `aria-label`.
   */
  children?: ReactNode;
  /** A line under the words: what being on does. */
  description?: ReactNode;
}

/**
 * An on/off switch for a setting that applies at once, such as the daily booking: a track
 * with a knob, at the right and blue while on. Its words are always shown.
 */
export function Switch({ children, description, ...props }: SwitchProps) {
  return (
    <AriaSwitch
      {...props}
      className="group flex min-h-11 cursor-pointer items-center justify-between gap-4 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children !== undefined && (
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-medium">{children}</span>
          {description !== undefined && <span className="text-sm text-muted">{description}</span>}
        </span>
      )}
      {/* The place of the knob tells the state, not its colour alone. */}
      <span
        aria-hidden="true"
        className="relative h-[22px] w-10 shrink-0 rounded-pill bg-faint transition-colors group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-stamp group-selected:bg-stamp motion-reduce:transition-none"
      >
        <span className="absolute top-[3px] left-[3px] size-4 rounded-full bg-field shadow-xs transition-transform group-selected:translate-x-[18px] motion-reduce:transition-none" />
      </span>
    </AriaSwitch>
  );
}
