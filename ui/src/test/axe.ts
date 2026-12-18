import axe from "axe-core";
import { expect } from "vitest";

/**
 * The WCAG 2.2 A and AA rules. Contrast is left out: jsdom draws nothing, so axe cannot
 * measure it; tokens.test.ts checks every pair of colours instead, and Storybook's a11y
 * panel checks the drawn pages.
 */
const OPTIONS: axe.RunOptions = {
  runOnly: {
    type: "tag",
    values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
  },
  rules: { "color-contrast": { enabled: false } },
};

/** Fail the test with each rule axe finds broken in `container`, and where. */
export async function expectNoAxeViolations(container: Element = document.body): Promise<void> {
  const { violations } = await axe.run(container, OPTIONS);
  const found = violations.map(
    ({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(" ")).join(", ")}`,
  );
  expect(found).toEqual([]);
}
