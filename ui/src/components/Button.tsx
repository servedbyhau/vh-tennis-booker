import type { Ref } from "react";
import { Button as AriaButton, type ButtonProps as AriaButtonProps } from "react-aria-components";
import { cn } from "../cn";
import { buttonVariants } from "./buttonVariants";

export interface ButtonProps extends Omit<AriaButtonProps, "className" | "style"> {
  variant?: "primary" | "secondary" | "danger" | "quiet";
  size?: "small" | "normal" | "large";
  className?: string;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * A button on React Aria's: pressed by mouse, touch, Enter or Space alike, `onPress` once each
 * time. It never submits a form unless `type` says so. `data-variant` and `data-size` name its
 * look for tests and styles around it.
 */
export function Button({
  variant = "secondary",
  size = "normal",
  className,
  ...props
}: ButtonProps) {
  return (
    <AriaButton
      {...props}
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size }), className)}
    />
  );
}
