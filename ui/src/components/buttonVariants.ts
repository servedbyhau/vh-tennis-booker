import { cva, type VariantProps } from "class-variance-authority";

/**
 * The look of a button, also for a link drawn as one (LinkButton, a download):
 * `primary` is the one main action of a screen, blue; `secondary` is outlined; `danger` is
 * outlined in red, for what cannot be taken back; `quiet` has no edge, for an action beside
 * the words it acts on. `large` is the action a section is about; `small` one inside a row.
 */
export const buttonVariants = cva(
  [
    "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-button border",
    "font-sans leading-tight font-medium whitespace-nowrap no-underline transition-colors",
    "disabled:pointer-events-none disabled:opacity-50 data-[pending]:cursor-progress",
    "pressed:translate-y-px motion-reduce:pressed:translate-y-0",
  ],
  {
    variants: {
      variant: {
        primary:
          "border-transparent bg-stamp text-on-ink shadow-xs hover:bg-stamp-strong hover:text-on-ink",
        secondary: "border-line bg-paper text-ink shadow-xs hover:bg-tint hover:text-ink",
        danger:
          "border-danger-border bg-paper text-danger-text shadow-xs hover:bg-danger-bg hover:text-danger-text",
        quiet: "border-transparent bg-transparent text-ink hover:bg-tint hover:text-ink",
      },
      size: {
        small: "h-8 px-3 text-sm",
        normal: "h-10 px-4 text-sm",
        large: "h-11 px-5 text-md font-semibold",
      },
    },
    defaultVariants: { variant: "secondary", size: "normal" },
  },
);

export type ButtonVariants = VariantProps<typeof buttonVariants>;
