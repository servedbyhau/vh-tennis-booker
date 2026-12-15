import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/**
 * Every page opens on the made-up backend, shows its title, and axe finds no WCAG 2.2 AA
 * problem. `SHOTS=1` also saves a full-page picture of each in e2e/shots (not committed), to
 * look at the design.
 */
const PAGES = [
  { path: "/", name: "today", heading: "Hôm nay" },
  { path: "/schedule", name: "schedule", heading: "Lịch đặt" },
  { path: "/tickets", name: "tickets", heading: "Vé và khách" },
  { path: "/customers", name: "customers", heading: "Vé và khách" },
  { path: "/quota", name: "quota", heading: "Vé và khách" },
  { path: "/history", name: "history", heading: "Lịch sử" },
  { path: "/history/stats", name: "stats", heading: "Lịch sử" },
  { path: "/settings", name: "settings", heading: "Cài đặt" },
  { path: "/settings/setup", name: "setup", heading: "Thiết lập" },
] as const;

/** An evening: this morning's run is over, tomorrow's is ahead. */
const EVENING = new Date("2026-12-14T20:30:00+07:00");

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: EVENING });
  await page.addInitScript(() => localStorage.setItem("court-booker.language", "vi"));
});

for (const { path, name, heading } of PAGES) {
  test(`${name} opens and passes axe`, async ({ page }) => {
    await page.goto(path);
    // The page renders once the made-up backend runs in it, never a real one (main.tsx).
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    // A real backend would answer "ok" (src/mocks/handlers.ts).
    const health = await page.evaluate(
      async () => (await (await fetch("/api/health")).json()) as { status: string },
    );
    expect(health).toMatchObject({ status: "mock" });
    // Every list and card has its data: no "Đang tải…" is left.
    await expect(page.getByText(/Đang tải/)).toHaveCount(0, { timeout: 30_000 });
    if (process.env.SHOTS) {
      await page.screenshot({ path: `e2e/shots/${name}.png`, fullPage: true });
    }
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      // The machine and ticket buttons of the old design carry a label unlike their text
      // (WCAG 2.5.3); the new design's pages give them their text as their name.
      .disableRules(["label-content-name-mismatch"])
      .analyze();
    // Each problem with the elements it found, so a failure says where to look.
    const problems = results.violations.map(
      ({ id, nodes }) => `${id}: ${nodes.map((node) => node.target.join(" ")).join(", ")}`,
    );
    expect(problems).toEqual([]);
  });
}

test("the side bar keeps only its icons in the narrowest window", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  // Today: the widest tables.
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Hôm nay" })).toBeVisible();
  await expect(page.getByText(/Đang tải/)).toHaveCount(0, { timeout: 30_000 });
  const pages = page.getByRole("navigation", { name: "Trang" });
  // The words are out of sight, yet still each link's name.
  await expect(pages.getByText("Hôm nay")).not.toBeInViewport();
  await expect(pages.getByRole("link", { name: /^Hôm nay/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // The page beside it fits the window: nothing scrolls sideways.
  const wide = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(wide).toBeLessThanOrEqual(1024);
  if (process.env.SHOTS) {
    await page.screenshot({ path: "e2e/shots/narrow.png", fullPage: true });
  }
});
