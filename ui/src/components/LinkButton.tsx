import type { ReactNode } from "react";
import { Link } from "react-router";
import styles from "./Button.module.css";

interface LinkButtonProps {
  /** The address it goes to, in the app. */
  to: string;
  variant?: "primary" | "secondary" | "quiet";
  size?: "small" | "normal" | "large";
  children: ReactNode;
}

/**
 * A link drawn as a button, for a fix that is on another page ("Chọn tài khoản"): it opens
 * that page, as a link does, so it can also open in a new tab.
 */
export function LinkButton({
  to,
  variant = "secondary",
  size = "normal",
  children,
}: LinkButtonProps) {
  return (
    <Link to={to} className={[styles.button, styles.link, styles[variant], styles[size]].join(" ")}>
      {children}
    </Link>
  );
}
