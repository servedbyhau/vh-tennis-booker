import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { Tab, TabList, TabPanel, Tabs } from "./Tabs";

function renderTabs() {
  return render(
    <Tabs>
      <TabList aria-label="Vé và khách">
        <Tab id="tickets">Vé</Tab>
        <Tab id="customers">Khách hàng</Tab>
      </TabList>
      <TabPanel id="tickets">Danh sách vé</TabPanel>
      <TabPanel id="customers">Danh sách khách</TabPanel>
    </Tabs>,
  );
}

describe("Tabs", () => {
  it("shows the first tab's part, then the one pressed", () => {
    renderTabs();

    expect(screen.getByRole("tab", { name: "Vé" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Danh sách vé");

    fireEvent.click(screen.getByRole("tab", { name: "Khách hàng" }));

    expect(screen.getByRole("tab", { name: "Khách hàng" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Danh sách khách");
  });

  it("breaks no accessibility rule", async () => {
    const { container } = renderTabs();

    await expectNoAxeViolations(container);
  });
});
