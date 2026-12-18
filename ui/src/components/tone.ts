/**
 * The meanings a status can have (docs/design.md, "Colour"): green, amber and red results,
 * grey for what no longer applies, blue for what is going on now. Each has its own text,
 * background and edge colour in tokens.css, and is always shown with an icon and words.
 */
export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral";

/** The classes of each meaning: its words and icon, its tinted background, its edge. */
export const TONE_CLASSES: Record<StatusTone, { text: string; bg: string; border: string }> = {
  success: { text: "text-success-text", bg: "bg-success-bg", border: "border-success-border" },
  warning: { text: "text-warning-text", bg: "bg-warning-bg", border: "border-warning-border" },
  danger: { text: "text-danger-text", bg: "bg-danger-bg", border: "border-danger-border" },
  info: { text: "text-info-text", bg: "bg-info-bg", border: "border-info-border" },
  neutral: { text: "text-neutral-text", bg: "bg-neutral-bg", border: "border-neutral-border" },
};
