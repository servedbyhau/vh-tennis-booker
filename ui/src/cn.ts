import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge, told the type sizes of the tokens that Tailwind lacks (`text-md`,
 * `text-display`), so it never takes one for a text colour and drops it.
 */
const twMerge = extendTailwindMerge({ extend: { theme: { text: ["md", "display"] } } });

/**
 * Join class names, dropping the false ones, and let a later Tailwind class win over an
 * earlier one of the same property: `cn("px-4", small && "px-2")` gives "px-2" when small.
 */
export function cn(...classes: ClassValue[]): string {
  return twMerge(clsx(classes));
}
