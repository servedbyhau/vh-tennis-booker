import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { Overview } from "../api/types";
import { paths } from "../paths";
import { expectNoAxeViolations } from "../test/axe";
import { reply, stubBackend } from "../test/backend";
import { overview } from "../test/overview";
import { createTestQueryClient, withQueryClient } from "../test/queries";
import { SiteHeader } from "./SiteHeader";

function renderHeader(path: string = paths.today, status: Overview = overview()) {
  stubBackend({ "GET /api/status": reply(status) });
  const Wrapper = withQueryClient(createTestQueryClient());
  return render(
    <Wrapper>
      <MemoryRouter initialEntries={[path]}>
        <SiteHeader />
      </MemoryRouter>
    </Wrapper>,
  );
}

/** The header's pages. */
function pages() {
  return within(screen.getByRole("navigation", { name: "Trang" }));
}

describe("SiteHeader", () => {
  it("leaves the version and the language to the Settings", () => {
    renderHeader();

    expect(screen.queryByText(/^v\d/)).not.toBeInTheDocument();
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
  });

  it.each([
    [paths.customers, "Vé và khách"],
    [paths.quota, "Vé và khách"],
    [paths.stats, "Lịch sử"],
    [paths.setup, "Cài đặt"],
    [paths.schedule, "Lịch đặt"],
  ])("marks the page of %s as %s", (path, name) => {
    renderHeader(path);

    expect(pages().getByRole("link", { name })).toHaveAttribute("aria-current", "page");
    expect(pages().getByRole("link", { name: "Hôm nay" })).not.toHaveAttribute("aria-current");
  });

  it("counts what stops the next 06:00 run on the Today link", async () => {
    const status = overview();
    renderHeader(paths.schedule, { ...status, schedule: { ...status.schedule, enabled: false } });

    expect(
      await pages().findByRole("link", { name: "Hôm nay, 1 việc chặn lượt 06:00" }),
    ).toHaveAttribute("href", paths.today);
  });

  it("has no accessibility violations", async () => {
    renderHeader();
    await expectNoAxeViolations();
  });
});
