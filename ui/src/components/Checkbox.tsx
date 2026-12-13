import type { ReactNode } from "react";
import { Checkbox as AriaCheckbox, type CheckboxProps } from "react-aria-components";
import styles from "./Checkbox.module.css";

interface Props extends Omit<CheckboxProps, "className" | "style" | "children"> {
  /** The words beside the box; give `aria-label` instead when the row around it names it. */
  children?: ReactNode;
}

/** A box to tick, for something on or off within a form or a list, or a row to select. */
export function Checkbox({ children, ...props }: Props) {
  return (
    <AriaCheckbox {...props} className={styles.checkbox}>
      {({ isIndeterminate }) => (
        <>
          <span aria-hidden="true" className={styles.box}>
            <svg viewBox="0 0 18 18" className={styles.mark}>
              {isIndeterminate ? <path d="M4 9h10" /> : <path d="M3.5 9.5l3.5 3.5 7.5-8" />}
            </svg>
          </span>
          {children !== undefined && <span className={styles.text}>{children}</span>}
        </>
      )}
    </AriaCheckbox>
  );
}
