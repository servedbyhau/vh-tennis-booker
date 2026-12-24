import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations } from "../test/axe";
import { MonthPicker } from "./MonthPicker";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 15, 9, 30));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("MonthPicker", () => {
  it("names the month and goes to the one before or after", () => {
    const onMonth = vi.fn();
    render(<MonthPicker month="2026-09" onMonth={onMonth} />);

    expect(screen.getByRole("group", { name: "Tháng" })).toHaveTextContent("Tháng 09/2026");
    fireEvent.click(screen.getByRole("button", { name: "Tháng trước" }));
    fireEvent.click(screen.getByRole("button", { name: "Tháng sau" }));

    expect(onMonth.mock.calls).toEqual([["2026-08"], ["2026-10"]]);
  });

  it("goes back to this month from another", () => {
    const onMonth = vi.fn();
    render(<MonthPicker month="2026-03" onMonth={onMonth} />);

    fireEvent.click(screen.getByRole("button", { name: "Tháng này" }));

    expect(onMonth).toHaveBeenCalledWith("2026-10");
  });

  it("goes no further than this month, or the last month given", () => {
    const { rerender } = render(<MonthPicker month="2026-10" onMonth={() => {}} />);
    expect(screen.getByRole("button", { name: "Tháng sau" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Tháng này" })).not.toBeInTheDocument();

    rerender(<MonthPicker month="2026-10" onMonth={() => {}} latest="2026-11" />);
    expect(screen.getByRole("button", { name: "Tháng sau" })).toBeEnabled();
  });

  it("goes back no further than the months kept", () => {
    render(<MonthPicker month="2025-10" onMonth={() => {}} />);
    expect(screen.getByRole("button", { name: "Tháng trước" })).toBeDisabled();
  });

  it("breaks no accessibility rule", async () => {
    const { container } = render(<MonthPicker month="2026-09" onMonth={() => {}} />);
    await expectNoAxeViolations(container);
  });
});
