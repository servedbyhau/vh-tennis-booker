import type { Ref } from "react";
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from "react-aria-components";
import styles from "./Button.module.css";

export interface ButtonProps extends Omit<AriaButtonProps, "className" | "style"> {
  /**
   * `primary`: the one main action of a screen, filled with ink; `secondary`: outlined;
   * `danger`: outlined in red, for what cannot be taken back; `quiet`: no edge, for an action
   * beside the words it acts on.
   */
  variant?: "primary" | "secondary" | "danger" | "quiet";
  /** `large` for the action a section is about; `small` for one inside a row. */
  size?: "small" | "normal" | "large";
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * A button of the paper design, on React Aria's: pressed by mouse, touch, Enter or Space
 * alike, `onPress` once each time. It never submits a form unless `type` says so.
 */
export function Button({
  variant = "secondary",
  size = "normal",
  className,
  ...props
}: ButtonProps) {
  const classes = [styles.button, styles[variant], styles[size], className].filter(Boolean);
  return <AriaButton {...props} className={classes.join(" ")} />;
}
