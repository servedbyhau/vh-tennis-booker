/** The classes of the dry run and the booking now, side by side in their card. */
export const dryRunStyles = {
  dryRun: "flex flex-none flex-col gap-2",
  line: "text-sm text-muted",
  /* Side by side where there is room, one under the other in a narrow column. */
  button: "flex flex-[1_1_140px]",
  fill: "flex-auto",
  passed: "font-semibold text-success-text",
  failed: "font-semibold text-danger-text",
  buttons: "flex flex-wrap gap-2",
  /* The question before a booking now, in the place of its button. */
  ask: "flex flex-[2_1_100%] flex-col gap-2 text-center text-sm [&_p]:m-0",
  answers: "flex gap-2 [&>*]:flex-1",
  /* Why the booking now did not start, over the buttons. */
  refused: "order-first m-0 flex-[1_1_100%] text-center text-sm text-danger-text",
} as const;
