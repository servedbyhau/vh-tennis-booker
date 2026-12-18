import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Stamp } from "./Stamp";

describe("Stamp", () => {
  it("shows its words as plain text", () => {
    render(
      <p>
        18:00–19:00 <Stamp>Đã đặt</Stamp>
      </p>,
    );

    expect(screen.getByText("Đã đặt")).toBeInTheDocument();
    expect(screen.getByText("Đã đặt").closest("p")).toHaveTextContent("18:00–19:00 Đã đặt");
  });

  it("marks a failure with its own tone", () => {
    render(<Stamp tone="danger">Không đặt được</Stamp>);

    expect(screen.getByText("Không đặt được")).toHaveAttribute("data-tone", "danger");
  });

  it("comes in a small size for the rows of a list", () => {
    render(
      <>
        <Stamp size="small">Đã đặt 2/2</Stamp>
        <Stamp>Đã đặt 1/1</Stamp>
      </>,
    );

    expect(screen.getByText("Đã đặt 2/2")).toHaveAttribute("data-size", "small");
    expect(screen.getByText("Đã đặt 1/1")).not.toHaveAttribute("data-size", "small");
  });
});
