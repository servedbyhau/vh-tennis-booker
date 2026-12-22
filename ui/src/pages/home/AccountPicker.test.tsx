import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Customer, QuotaReading, Settings } from "../../api/types";
import { paths } from "../../paths";
import { renderApp } from "../../test/app";
import { type Reply, reply, requestsTo } from "../../test/backend";
import { expectNoAxeViolations } from "../../test/axe";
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
    pending: null,
    read_at: "2026-10-15T21:05:00",
    ...fields,
  };
}

const AN = customer("a1", {
  accounts: [
    account("b1", { device: 0, quota: [tennis(2)] }),
    account("b2", { label: "Căn B", phone: "0900000022", quota: [tennis(7)] }),
    account("b3", { label: "", phone: "0900000033", device: 1, quota: [tennis(6)] }),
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

/** The first machine's card, its account read: the button that opens the choice. */
async function openMachine(
  customers: Customer[],
  extra: Record<string, Reply> = {},
  booking: Partial<Settings> = {},
) {
  const app = renderApp(paths.schedule, {
    "GET /api/status": reply(overview()),
    "GET /api/settings": reply(settings(booking)),
    "GET /api/runs": reply([]),
    "GET /api/customers": reply(customers),
    ...extra,
  });
  const button = await screen.findByRole("button", { name: /^Tài khoản/ });
  return { ...app, button };
}

/** Open the choice of machine 1's account. */
function openDialog(button: HTMLElement) {
  fireEvent.click(button);
  return within(screen.getByRole("dialog", { name: "Chọn tài khoản cho Máy 1" }));
}

/** The customers to choose from, the one shown in brackets. */
function customersIn() {
  return within(within(screen.getByRole("dialog")).getByRole("list", { name: "Khách" }))
    .getAllByRole("button")
    .map((item) => {
      const text = item.textContent ?? "";
      return item.getAttribute("aria-pressed") === "true" ? `[${text}]` : text;
    });
}

/** The accounts shown, as their tooltips name them; the one in use in brackets. */
function accountsIn() {
  return within(within(screen.getByRole("dialog")).getByRole("region"))
    .getAllByRole<HTMLButtonElement>("button")
    .map((item) => {
      const text = `${item.title}${item.disabled ? " (off)" : ""}`;
      return item.getAttribute("aria-pressed") === "true" ? `[${text}]` : text;
    });
}

/**
 * What each account shown says it has left, in order, as it shows it (not what is hidden): a
 * count, or a lock and the word a screen reader says for it.
 */
function lefts() {
  return within(within(screen.getByRole("dialog")).getByRole("region"))
    .getAllByRole<HTMLButtonElement>("button")
    .map((item) => {
      const left = item.querySelector("[class*='left']");
      if (left?.querySelector("svg")) {
        return `lock ${left.querySelector(".visually-hidden")?.textContent}`;
      }
      return Array.from(left?.childNodes ?? [])
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent)
        .join("");
    });
}

describe("AccountPicker", () => {
  it("shows the account in use on the machine's card, with what it has left", async () => {
    const { button } = await openMachine([AN, BINH, customer("a4", { name: "Chưa có" })]);
    expect(button).toHaveTextContent("Tài khoản: Căn A0900000011còn 6/8");
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens over the page: the customers on the left, the one in use's accounts beside", async () => {
    const { button } = await openMachine([AN, BINH, customer("a4", { name: "Chưa có" })]);
    const dialog = openDialog(button);

    expect(dialog.getByText("Tennis · 10/2026")).toBeVisible();
    // A customer without accounts is none of them.
    expect(customersIn()).toEqual(["[Anh Anđang dùng]", "Chị Bình1 tài khoản"]);
    expect(dialog.getByRole("heading", { name: "Tài khoản của Anh An" })).toBeVisible();
    // The label alone under the number; when each was read is in its count's tooltip.
    expect(accountsIn()).toEqual(["[0900000011 · Căn A]", "0900000022 · Căn B", "0900000033"]);
    expect(lefts()).toEqual(["6", "1", "2"]);
    expect(dialog.getByTitle(/^Còn 6 lượt tháng 10\/2026 · /)).toHaveAttribute(
      "title",
      expect.stringContaining("Tennis: đã dùng 2/8 của tháng 10/2026, đọc lúc 21:05"),
    );
    // Another machine's account: a machine and its number, the words in the tooltip.
    expect(dialog.getByTitle("Đang dùng ở Máy 2")).toHaveTextContent(/^2Đang dùng ở Máy 2$/);
    expect(dialog.getByRole("link", { name: "Quản lý khách hàng" })).toHaveAttribute(
      "href",
      paths.customers,
    );

    fireEvent.click(dialog.getByRole("button", { name: /^Chị Bình/ }));
    expect(customersIn()).toEqual(["Anh Anđang dùng", "[Chị Bình1 tài khoản]"]);
    expect(accountsIn()).toEqual(["mất mật khẩu, bấm sửa để nhập lại (off)"]);
    await expectNoAxeViolations(document.body);
  });

  it("finds a customer by an account's phone number", async () => {
    const { button } = await openMachine([AN, FREE]);
    const dialog = openDialog(button);
    fireEvent.change(dialog.getByRole("searchbox", { name: "Tìm khách hoặc SĐT" }), {
      target: { value: "0900000055" },
    });
    expect(customersIn()).toEqual(["[Anh Cường1 tài khoản]"]);
    expect(accountsIn()).toEqual(["0900000055"]);

    fireEvent.change(dialog.getByRole("searchbox"), { target: { value: "không ai" } });
    expect(dialog.getByText("Không có khách nào khớp.")).toBeVisible();
    expect(dialog.queryByRole("region")).not.toBeInTheDocument();
  });

  it("locks an account with every booking used, for now or for good", async () => {
    const full = customer("a5", {
      name: "Chị Dung",
      accounts: [
        account("b6", { label: "", phone: "0900000066", quota: [tennis(8, { pending: 2 })] }),
        account("b7", { label: "", phone: "0900000077", quota: [tennis(8, { pending: 0 })] }),
        account("b8", { label: "", phone: "0900000088", quota: [tennis(8)] }),
      ],
    });
    const { button } = await openMachine([full]);
    const dialog = openDialog(button);

    expect(lefts()).toEqual(["lock Tạm hết", "lock Hết hẳn", "lock Tạm hết"]);
    expect(accountsIn().map((item) => item.endsWith(" (off)"))).toEqual([true, true, true]);
    expect(dialog.getByText("Hết hẳn").parentElement).toHaveAttribute(
      "title",
      expect.stringContaining("khóa đến hết tháng 10/2026"),
    );
    expect(dialog.getAllByText("Tạm hết")[0]?.parentElement).toHaveAttribute(
      "title",
      expect.stringContaining("khi đó tự mở lại"),
    );
    await expectNoAxeViolations(document.body);
  });

  it("shows the account in use locked on the card, still pressed", async () => {
    const full = customer("a1", {
      accounts: [account("b1", { device: 0, quota: [tennis(8, { pending: 1 })] })],
    });
    const { button } = await openMachine([full]);
    expect(button).toHaveTextContent("Tạm hết");
    openDialog(button);
    expect(accountsIn()).toEqual(["[0900000011 · Căn A]"]);
  });

  it("marks a quota not read for the month", async () => {
    const { button } = await openMachine([FREE]);
    const dialog = openDialog(button);
    expect(lefts()).toEqual(["?"]);
    expect(dialog.getByTitle("Chưa đọc hạn mức Tennis tháng 10/2026")).toBeVisible();
  });

  it("counts the sport the machine books, not another", async () => {
    const { button } = await openMachine([AN], {}, { sport: "pickleball" });
    expect(button).toHaveTextContent("Căn A0900000011?");
    const dialog = openDialog(button);
    expect(dialog.getByText("Pickleball · 10/2026")).toBeVisible();
  });

  it("shows what the account in use has left, without a warning", async () => {
    const short = customer("a1", {
      accounts: [account("b1", { device: 0, quota: [tennis(7)] })],
    });
    const { button } = await openMachine([short]);
    await waitFor(() => expect(button).toHaveTextContent("còn 1/8"));
    expect(button).not.toHaveTextContent(/chọn tài khoản khác/);
  });

  it("books with the account pressed, with one press, and closes", async () => {
    const { button, fetch } = await openMachine([AN, FREE], {
      "PUT /api/machines/0/account": reply(FREE),
    });
    const read = requestsTo(fetch, "GET /api/customers");
    const dialog = openDialog(button);
    fireEvent.click(dialog.getByRole("button", { name: /^Anh Cường/ }));
    fireEvent.click(dialog.getByRole("button", { name: /0900000055/ }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(requestsTo(fetch, "PUT /api/machines/0/account")).toBe(1);
    expect(requestsTo(fetch, "GET /api/customers")).toBe(read + 1);
  });

  it("asks before it takes the account of another machine", async () => {
    const { button, fetch } = await openMachine([AN], {
      "PUT /api/machines/0/account": reply(AN),
    });
    const dialog = openDialog(button);
    fireEvent.click(dialog.getByRole("button", { name: /0900000033/ }));
    expect(dialog.getByText("Chuyển từ Máy 2 sang Máy 1?")).toBeVisible();
    expect(requestsTo(fetch, "PUT /api/machines/0/account")).toBe(0);

    fireEvent.click(dialog.getByRole("button", { name: "Thôi" }));
    expect(dialog.queryByText(/sang Máy 1/)).not.toBeInTheDocument();

    fireEvent.click(dialog.getByRole("button", { name: /0900000033/ }));
    fireEvent.click(dialog.getByRole("button", { name: "Chuyển" }));
    await waitFor(() => expect(requestsTo(fetch, "PUT /api/machines/0/account")).toBe(1));
  });

  it("books with none", async () => {
    const { button, fetch } = await openMachine([AN], {
      "DELETE /api/machines/0/account": reply(null, 204),
    });
    const dialog = openDialog(button);
    fireEvent.click(dialog.getByRole("button", { name: "Không chọn tài khoản" }));
    await waitFor(() => expect(requestsTo(fetch, "DELETE /api/machines/0/account")).toBe(1));
  });

  it("sends nothing for the choice there is", async () => {
    const { button, fetch } = await openMachine([AN]);
    const dialog = openDialog(button);
    fireEvent.click(dialog.getByRole("button", { name: /^0900000011/ }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(fetch.mock.calls.every(([request]) => request.method === "GET")).toBe(true);
  });

  it("closes on Escape and gives the focus back", async () => {
    const { button } = await openMachine([AN]);
    button.focus();
    openDialog(button);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(button).toHaveFocus());
  });

  it("says what a machine without an account books with", async () => {
    const { button } = await openMachine([FREE]);
    expect(button).toHaveTextContent("Tài khoản: Chưa chọn tài khoản");
  });

  it("says why an account was not taken, and stays open", async () => {
    const { button } = await openMachine([AN], {
      "PUT /api/machines/0/account": reply({ error: "lock_held", detail: "running" }, 409),
    });
    const dialog = openDialog(button);
    fireEvent.click(dialog.getByRole("button", { name: /0900000022/ }));
    expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Đang có một lượt chạy khác. Hãy chờ nó xong rồi thử lại.",
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(button).toHaveTextContent("0900000011"); // as it is
  });

  it("leads to the customers while there are none", async () => {
    const { button } = await openMachine([]);
    const dialog = openDialog(button);
    expect(dialog.getByText(/Chưa có khách nào có tài khoản/)).toBeVisible();
    expect(dialog.getByRole("link", { name: "Quản lý khách hàng" })).toBeVisible();
  });
});
