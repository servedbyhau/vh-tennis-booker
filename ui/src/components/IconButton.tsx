import { Button, Tooltip, TooltipTrigger, type ButtonProps } from "react-aria-components";
import { Icon, type IconName } from "./Icon";
import styles from "./IconButton.module.css";

interface IconButtonProps extends Omit<ButtonProps, "className" | "style" | "children"> {
  icon: IconName;
  /** What it does: what screen readers say, and the tooltip on hover or keyboard focus. */
  label: string;
  /** `solid`: filled, the one main action of a part; `danger`: red, for what removes. */
  variant?: "plain" | "solid" | "danger";
  className?: string;
}

/** A round button of an icon alone, its words in a tooltip that the keyboard opens too. */
export function IconButton({
  icon,
  label,
  variant = "plain",
  className,
  ...props
}: IconButtonProps) {
  const classes = [styles.button, styles[variant], className].filter(Boolean);
  return (
    <TooltipTrigger delay={400} closeDelay={0}>
      <Button {...props} aria-label={label} className={classes.join(" ")}>
        <Icon name={icon} />
      </Button>
      <Tooltip offset={6} className={styles.tooltip}>
        {label}
      </Tooltip>
    </TooltipTrigger>
  );
}
