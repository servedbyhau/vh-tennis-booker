import type { ReactNode } from "react";
import { Checkbox as AriaCheckbox, type CheckboxProps } from "react-aria-components";

interface Props extends Omit<CheckboxProps, "className" | "style" | "children"> {
  /** The words beside the box; give `aria-label` instead when the row around it names it. */
  children?: ReactNode;
}

/** A box to tick, for something on or off within a form or a list, or a row to select. */
export function Checkbox({ children, ...props }: Props) {
  return (
    <AriaCheckbox
      {...props}
      // At least 24 px to press even with no words beside the box.
      className="group inline-flex min-h-6 min-w-6 cursor-pointer items-center gap-2 text-sm text-ink disabled:cursor-not-allowed disabled:opacity-50"
    >
      {({ isIndeterminate }) => (
        <>
          <span
            aria-hidden="true"
            className="grid size-[18px] shrink-0 place-items-center rounded-control border border-field-border bg-field shadow-xs group-indeterminate:border-stamp group-indeterminate:bg-stamp group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-stamp group-selected:border-stamp group-selected:bg-stamp"
          >
            <svg
              viewBox="0 0 18 18"
              className="invisible size-3.5 fill-none stroke-on-ink stroke-[2.5] [stroke-linecap:round] [stroke-linejoin:round] group-indeterminate:visible group-selected:visible"
            >
              {isIndeterminate ? <path d="M4 9h10" /> : <path d="M3.5 9.5l3.5 3.5 7.5-8" />}
            </svg>
          </span>
          {children !== undefined && <span className="leading-normal">{children}</span>}
        </>
      )}
    </AriaCheckbox>
  );
}
