import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { Overview } from "../api/types";
import { paths } from "../paths";
import { expectNoAxeViolations } from "../test/axe";
import { reply, stubBackend } from "../test/backend";
import { overview } from "../test/overview";
import { createTestQueryClient, withQueryClient } from "../test/queries";
import { Sidebar } from "./Sidebar";

function renderSidebar(path: string = paths.overview, status: Overview = overview()) {
  stubBackend({ "GET /api/status": reply(status) });
  const Wrapper = withQueryClient(createTestQueryClient());
  return render(
    <Wrapper>
      <MemoryRouter initialEntries={[path]}>
        <Sidebar />
      </MemoryRouter>
    </Wrapper>,
  );
}

/** The side bar's pages. */
function pages() {
  return within(screen.getByRole("navigation", { name: "Trang" }));
}

describe("Sidebar", () => {
  it("opens with the logo, named Court Booker, and the version installed", async () => {
    renderSidebar();

    expect(screen.getByText("Court Booker")).toBeInTheDocument();
    expect(await screen.findByText("v0.6.0")).toBeInTheDocument();
  });

  it("leaves the language to the Settings", () => {
    renderSidebar();

    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
  });

  it.each([
    [paths.tickets, "Vé"],
    [paths.customers, "Khách"],
    [paths.quota, "Hạn mức"],
    [paths.stats, "Lịch sử"],
    [paths.setup, "Cài đặt"],
    [paths.schedule, "Lịch đặt"],
  ])("marks the page of %s as %s", (path, name) => {
    renderSidebar(path);

    expect(pages().getByRole("link", { name })).toHaveAttribute("aria-current", "page");
    expect(pages().getByRole("link", { name: "Tổng quan" })).not.toHaveAttribute("aria-current");
  });

  it("counts what stops the next 06:00 run on the Overview link", async () => {
    const status = overview();
    renderSidebar(paths.schedule, { ...status, schedule: { ...status.schedule, enabled: false } });

    expect(
      await pages().findByRole("link", { name: "Tổng quan, 1 việc chặn lượt 06:00" }),
    ).toHaveAttribute("href", paths.overview);
  });

  it("has no accessibility violations", async () => {
    renderSidebar();
    await expectNoAxeViolations();
  });
});
