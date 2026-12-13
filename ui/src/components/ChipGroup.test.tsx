import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { ChipGroup } from "./ChipGroup";

const SPORTS = [
  { id: "all", label: "Tất cả" },
  { id: "tennis", label: "Tennis" },
  { id: "pickleball", label: "Pickleball" },
] as const;

describe("ChipGroup", () => {
  it("marks the chip chosen and reports another", () => {
    const onChange = vi.fn();
    render(<ChipGroup label="Môn" items={SPORTS} selected={["all"]} onChange={onChange} />);

    expect(screen.getByRole("row", { name: "Tất cả" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("row", { name: "Tennis" }));

    expect(onChange).toHaveBeenCalledWith(["tennis"]);
  });

  it("adds to the chosen ones when several may be", () => {
    const onChange = vi.fn();
    render(
      <ChipGroup
        label="Môn"
        items={SPORTS}
        selectionMode="multiple"
        selected={["tennis"]}
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole("row", { name: "Pickleball" }));

    expect(onChange).toHaveBeenCalledWith(["tennis", "pickleball"]);
  });

  it("is named by its label", () => {
    render(<ChipGroup label="Môn" items={SPORTS} selected={["all"]} onChange={() => {}} />);

    expect(screen.getByRole("grid", { name: "Môn" })).toBeInTheDocument();
  });

  it("breaks no accessibility rule", async () => {
    const { container } = render(
      <ChipGroup label="Môn" hideLabel items={SPORTS} selected={["all"]} onChange={() => {}} />,
    );

    await expectNoAxeViolations(container);
  });
});
