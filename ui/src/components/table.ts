/**
 * The look of a table of things side by side, such as the machines on the Today page: a white
 * card, a quiet head row, a hairline between rows. A row group (`tbody`) holds one thing with
 * the rows under it, so a screen reader and a test find them together. The frame is a `div`
 * around the table: a table's own corners do not round.
 */
export const TABLE = {
  frame: "overflow-hidden rounded-card bg-paper shadow-card",
  table: "w-full border-collapse text-sm",
  head: "border-b border-hairline text-left text-xs font-medium text-muted",
  th: "px-4 py-2.5 font-medium first:pl-5 last:pr-5",
  group: "border-t border-hairline first-of-type:border-t-0",
  td: "px-4 py-3.5 align-top first:pl-5 last:pr-5",
} as const;
