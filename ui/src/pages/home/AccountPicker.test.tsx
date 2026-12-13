import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Customer, QuotaReading, Settings } from "../../api/types";
import { paths } from "../../paths";
import { renderApp } from "../../test/app";
import { type Reply, reply, requestsTo } from "../../test/backend";
import { account, customer } from "../../test/customers";
import { overview } from "../../test/overview";
import { settings } from "../../test/settings";

/** A read of the tennis quota for October, the month of the next booking (18/10). */
function tennis(used: number, fields: Partial<QuotaReading> = {}): QuotaReading {
  return {
    utility: "Sân Tennis",
    sport: "tennis",
    month: "2026-10",
    used,
    month_limit: 8,
    read_at: "2026-10-15T21:05:00",
    ...fields,
  };
}

const AN = customer("a1", {
  accounts: [
    account("b1", { device: 0, quota: [tennis(2)] }),
    account("b2", { label: "Căn B", phone: "0900000022", quota: [tennis(7)] }),
    account("b3", { label: "", phone: "0900000033", device: 1, quota: [tennis(8)] }),
  ],
});
const BINH = customer("a2", {
  name: "Chị Bình",
  accounts: [account("b4", { label: "", phone: null })],
});
/** A customer whose accounts no machine has, its quota never read. */
const FREE = customer("a3", {
  name: "Anh Cường",
  accounts: [account("b5", { label: "", phone: "0900000055" })],
});

/** The first machine's part of the Setup, its account read. */
async function openMachine(
  customers: Customer[],
  extra: Record<string, Reply> = {},
  booking: Partial<Settings> = {},
) {
  const app = renderApp(paths.overview, {
    "GET /api/status": reply(overview()),
    "GET /api/settings": reply(settings(booking)),
    "GET /api/runs": reply([]),
    "GET /api/customers": reply(customers),
    ...extra,
  });
  // The line at the top reads the customers too.
  await within(screen.getByRole("banner")).findByText(/●/);
  const machine = within(await screen.findByRole("region", { name: "Máy 1" }));
  const button = await machine.findByRole("button", { name: /^Tài khoản/ });
  return { ...app, machine, button };
}

/** The lines to choose, as their tooltips name them; the one in use in brackets. */
function listed(list: HTMLElement) {
  return within(list)
    .getAllByRole<HTMLButtonElement>("button")
    .map((item) => {
      const text = `${item.title}${item.disabled ? " (off)" : ""}`;
      return item.getAttribute("aria-pressed") === "true" ? `[${text}]` : text;
    });
}

/** What each account line says it has left, in order. */
function lefts(list: HTMLElement) {
  return within(list)
    .getAllByRole<HTMLButtonElement>("button")
    .map((item) => item.querySelector("[class*='left']")?.firstChild?.textContent ?? "");
}

describe("AccountPicker", () => {
  it("shows the account in use with what it has left of the machine's sport", async () => {
    const { machine, button } = await openMachine([AN, BINH, customer("a4", { name: "Chưa có" })]);
    expect(button).toHaveTextContent("Tài khoản0900000011 · Căn Acòn 6/8");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(machine.queryByRole("group", { name: "Tài khoản" })).not.toBeInTheDocument();
  });

  it("lists every account at once under its customer, each with what it has left", async () => {
    const { machine, button } = await openMachine([AN, BINH, customer("a4", { name: "Chưa có" })]);
    fireEvent.click(button);

    expect(button).toHaveAttribute("aria-expanded", "true");
    const list = machine.getByRole("group", { name: "Tài khoản" });
    expect(within(list).getByText("Tennis · tháng 10/2026")).toBeVisible();
    expect(
      within(list)
        .getAllByRole("heading")
        .map((head) => head.textContent),
    ).toEqual(["Anh An", "Chị Bình"]);
    expect(listed(list)).toEqual([
      "[0900000011 · Căn A]",
      "0900000022 · Căn B",
      "0900000033",
      "mất mật khẩu, bấm sửa để nhập lại (off)",
      "Không chọn · Dùng tài khoản đang đăng nhập trong MuMu",
    ]);
    // 2 slots booked: one left is too few, none is none.
    expect(lefts(list)).toEqual(["còn 6", "còn 1", "còn 0", "", ""]);
    expect(within(list).getByText("đang ở Máy 2")).toBeVisible();
    expect(within(list).getByText("còn 6")).toHaveAttribute(
      "title",
      expect.stringContaining("Tennis: đã dùng 2/8 của tháng 10/2026"),
    );
    // A customer without accounts is none of them.
    expect(within(list).queryByText("Chưa có")).not.toBeInTheDocument();
    expect(within(list).getByRole("link", { name: "Quản lý khách hàng" })).toHaveAttribute(
      "href",
      paths.customers,
    );
  });

  it("marks a quota not read for the month", async () => {
    const { machine, button } = await openMachine([FREE]);
    fireEvent.click(button);
    const list = machine.getByRole("group", { name: "Tài khoản" });
    expect(lefts(list)).toEqual(["?", ""]);
    expect(within(list).getByTitle("Chưa đọc hạn mức Tennis tháng 10/2026")).toBeVisible();
  });

  it("counts the sport the machine books, not another", async () => {
    const { machine, button } = await openMachine([AN], {}, { sport: "pickleball" });
    expect(button).toHaveTextContent("Căn A?");
    fireEvent.click(button);
    expect(machine.getByText("Pickleball · tháng 10/2026")).toBeVisible();
  });

  it("says why the account in use is marked", async () => {
    const short = customer("a1", {
      accounts: [account("b1", { device: 0, quota: [tennis(7)] })],
    });
    const { button } = await openMachine([short]);
    await waitFor(() =>
      expect(button).toHaveTextContent("Cần 2 ca, chỉ còn 1: chọn tài khoản khác"),
    );
    expect(button).toHaveTextContent("còn 1/8");
  });

  it("books with the account pressed, with one press, and shuts", async () => {
    const { machine, button, fetch } = await openMachine([AN, FREE], {
      "PUT /api/machines/0/account": reply(FREE),
    });
    const read = requestsTo(fetch, "GET /api/customers");
    fireEvent.click(button);
    fireEvent.click(machine.getByRole("button", { name: /0900000055/ }));

    await waitFor(() => expect(button).toHaveAttribute("aria-expanded", "false"));
    expect(requestsTo(fetch, "PUT /api/machines/0/account")).toBe(1);
    expect(requestsTo(fetch, "GET /api/customers")).toBe(read + 1);
    expect(button).toHaveFocus();
  });

  it("asks before it takes the account of another machine", async () => {
    const { machine, button, fetch } = await openMachine([AN], {
      "PUT /api/machines/0/account": reply(AN),
    });
    fireEvent.click(button);
    fireEvent.click(machine.getByRole("button", { name: /0900000033/ }));
    expect(machine.getByText("Chuyển từ Máy 2 sang Máy 1?")).toBeVisible();
    expect(requestsTo(fetch, "PUT /api/machines/0/account")).toBe(0);

    fireEvent.click(machine.getByRole("button", { name: "Thôi" }));
    expect(machine.queryByText(/sang Máy 1/)).not.toBeInTheDocument();

    fireEvent.click(machine.getByRole("button", { name: /0900000033/ }));
    fireEvent.click(machine.getByRole("button", { name: "Chuyển" }));
    await waitFor(() => expect(requestsTo(fetch, "PUT /api/machines/0/account")).toBe(1));
  });

  it("books with none", async () => {
    const { machine, button, fetch } = await openMachine([AN], {
      "DELETE /api/machines/0/account": reply(null, 204),
    });
    fireEvent.click(button);
    fireEvent.click(machine.getByRole("button", { name: /^Không chọn/ }));
    await waitFor(() => expect(requestsTo(fetch, "DELETE /api/machines/0/account")).toBe(1));
  });

  it("sends nothing for the choice there is", async () => {
    const { machine, button, fetch } = await openMachine([AN]);
    fireEvent.click(button);
    fireEvent.click(machine.getByRole("button", { name: /^0900000011/ }));
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(fetch.mock.calls.every(([request]) => request.method === "GET")).toBe(true);
  });

  it("shuts on Escape", async () => {
    const { machine, button } = await openMachine([AN]);
    fireEvent.click(button);
    fireEvent.keyDown(machine.getByRole("button", { name: /0900000022/ }), { key: "Escape" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
  });

  it("says what a machine without an account books with", async () => {
    const { button } = await openMachine([FREE]);
    expect(button).toHaveTextContent("Tài khoảnĐang theo tài khoản có sẵn trong MuMu");
  });

  it("says why an account was not taken, and keeps the list open", async () => {
    const { machine, button } = await openMachine([AN], {
      "PUT /api/machines/0/account": reply({ error: "lock_held", detail: "running" }, 409),
    });
    fireEvent.click(button);
    fireEvent.click(machine.getByRole("button", { name: /0900000022/ }));
    expect(await machine.findByRole("alert")).toHaveTextContent(
      "Đang có một lượt chạy khác. Hãy chờ nó xong rồi thử lại.",
    );
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveTextContent("0900000011"); // as it is
  });

  it("leads to the customers while there are none", async () => {
    const { machine, button } = await openMachine([]);
    fireEvent.click(button);
    expect(machine.getByRole("link", { name: "Quản lý khách hàng" })).toBeVisible();
  });
});
