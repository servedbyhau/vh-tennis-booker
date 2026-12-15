import { cva } from "class-variance-authority";
import { Button, Tooltip, TooltipTrigger, type ButtonProps } from "react-aria-components";
import { cn } from "../cn";
import { Icon, type IconName } from "./Icon";

interface IconButtonProps extends Omit<ButtonProps, "className" | "style" | "children"> {
  icon: IconName;
  /** What it does: what screen readers say, and the tooltip on hover or keyboard focus. */
  label: string;
  /** `solid`: filled, the one main action of a part; `danger`: red, for what removes. */
  variant?: "plain" | "solid" | "danger";
  className?: string;
}

const iconButton = cva(
  [
    "grid size-9 shrink-0 cursor-pointer place-items-center rounded-button border-0 p-0 text-md",
    "transition-colors disabled:pointer-events-none disabled:opacity-50",
  ],
  {
    variants: {
      variant: {
        plain:
          "bg-transparent text-muted hover:bg-tint hover:text-ink aria-expanded:bg-tint aria-expanded:text-ink",
        solid: "bg-stamp text-on-ink hover:bg-stamp-strong",
        // Red once pointed at, so a list of them is not a red column.
        danger:
          "bg-transparent text-muted hover:bg-danger-bg hover:text-danger-text aria-expanded:bg-danger-bg aria-expanded:text-danger-text",
      },
    },
  },
);

/** A square button of an icon alone, its words in a tooltip that the keyboard opens too. */
export function IconButton({
  icon,
  label,
  variant = "plain",
  className,
  ...props
}: IconButtonProps) {
  return (
    <TooltipTrigger delay={400} closeDelay={0}>
      <Button
        {...props}
        aria-label={label}
        data-variant={variant}
        className={cn(iconButton({ variant }), className)}
      >
        <Icon name={icon} />
      </Button>
      <Tooltip
        offset={6}
        className="max-w-[280px] rounded-control bg-ink px-2 py-1 text-xs font-medium text-on-ink shadow-md"
      >
        {label}
      </Tooltip>
    </TooltipTrigger>
  );
}
