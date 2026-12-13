import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Customer } from "../../api/types";
import i18n from "../../i18n";
import { paths } from "../../paths";
import { renderApp } from "../../test/app";
import { type Reply, reply, requestsTo } from "../../test/backend";
import { account, customer } from "../../test/customers";
import { overview } from "../../test/overview";
import { settings } from "../../test/settings";

const AN = customer("a1", {
  representative: "Nguyễn Văn An",
  contact: "Zalo An",
  note: "gọi trước",
  accounts: [account("b1", { device: 1 }), account("b2", { label: "", phone: "0900000022" })],
});
const BINH = customer("a2", { name: "Chị Bình" });

async function openPage(customers: Customer[] = [AN, BINH], extra: Record<string, Reply> = {}) {
  const app = renderApp(paths.customers, {
    "GET /api/status": reply(overview()),
    "GET /api/settings": reply(settings()),
    "GET /api/customers": reply(customers),
    ...extra,
  });
  // The line at the top reads the customers too.
  await within(screen.getByRole("banner")).findByText(/●/);
  await screen.findByRole("button", { name: "Thêm khách" });
  return app;
}

function card(name: string) {
  return within(screen.getByRole("region", { name }));
}

/** Read the JSON body of the last request to "METHOD /path". */
async function sent(fetch: Awaited<ReturnType<typeof openPage>>["fetch"], key: string) {
  const found = fetch.mock.calls
    .map(([request]) => request)
    .filter((request) => `${request.method} ${new URL(request.url).pathname}` === key)
    .at(-1);
  return found === undefined ? undefined : ((await found.clone().json()) as unknown);
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function press(name: string, nth = 0) {
  fireEvent.click(screen.getAllByRole("button", { name })[nth]!);
}

/** The customers listed; the one shown in brackets. */
function listed() {
  return within(screen.getByRole("navigation", { name: "Khách hàng" }))
    .getAllByRole("button")
    .map((item) =>
      item.getAttribute("aria-current") === "true" ? `[${item.textContent}]` : item.textContent,
    );
}

function choose(name: RegExp) {
  fireEvent.click(
    within(screen.getByRole("navigation", { name: "Khách hàng" })).getByRole("button", { name }),
  );
}

describe("Management customers", () => {
  it("lists them, the first one shown with its accounts", async () => {
    await openPage();
    expect(listed()).toEqual(["[Anh AnNguyễn Văn An22 tài khoản]", "Chị Bình00 tài khoản"]);
    const facts = card("Anh An").getAllByRole("definition");
    expect(facts.map((fact) => fact.textContent)).toEqual([
      "Nguyễn Văn An",
      "Zalo An",
      "gọi trước",
    ]);
    expect(
      card("Anh An")
        .getAllByRole("listitem")
        .map((row) => row.textContent),
    ).toEqual(["0900000011Căn A", "0900000022"]);
  });

  it("shows the one pressed, with no form left open, and keeps it in the address", async () => {
    const { router } = await openPage();
    press("Thêm tài khoản");
    choose(/^Chị Bình/);
    expect(card("Chị Bình").getByText("Chưa có tài khoản nào.")).toBeVisible();
    expect(card("Chị Bình").getByText("Chưa có thông tin liên hệ.")).toBeVisible();
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(router.state.location.search).toBe("?customer=a2");
    expect(listed()).toEqual(["Anh AnNguyễn Văn An22 tài khoản", "[Chị Bình00 tài khoản]"]);
  });

  it("says what to do without customers", async () => {
    await openPage([]);
    expect(screen.getByText(/^Chưa có khách nào\./)).toBeVisible();
  });

  it("adds one, its name ready to type, and shows it", async () => {
    const { fetch, router } = await openPage([AN], { "POST /api/customers": reply(BINH, 201) });
    const read = requestsTo(fetch, "GET /api/customers");
    press("Thêm khách");
    expect(screen.getByLabelText("Tên khách hoặc nhóm")).toHaveFocus();
    expect(listed()).toEqual(["Anh AnNguyễn Văn An22 tài khoản"]); // none shown meanwhile
    type("Tên khách hoặc nhóm", "Nhóm Bình");
    type("Người đại diện", "Chị Bình");
    type("Liên hệ (SĐT, Zalo)", "Zalo Bình");
    type("Ghi chú", "mới");
    press("Lưu");
    await waitFor(() => expect(router.state.location.search).toBe("?customer=a2"));
    expect(await sent(fetch, "POST /api/customers")).toEqual({
      name: "Nhóm Bình",
      representative: "Chị Bình",
      contact: "Zalo Bình",
      note: "mới",
    });
    expect(requestsTo(fetch, "GET /api/customers")).toBe(read + 1);
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
  });

  it("goes back to the one shown when adding is given up", async () => {
    await openPage([AN]);
    press("Thêm khách");
    press("Không lưu");
    expect(card("Anh An").getByRole("heading", { name: "Anh An" })).toBeVisible();
  });

  it("changes one", async () => {
    const { fetch } = await openPage([AN], { "PUT /api/customers/a1": reply(AN) });
    press("Sửa");
    expect(screen.getByLabelText("Tên khách hoặc nhóm")).toHaveValue("Anh An");
    type("Tên khách hoặc nhóm", "An");
    press("Lưu");
    await waitFor(() => expect(requestsTo(fetch, "PUT /api/customers/a1")).toBe(1));
    expect(await sent(fetch, "PUT /api/customers/a1")).toEqual({
      name: "An",
      representative: "Nguyễn Văn An",
      contact: "Zalo An",
      note: "gọi trước",
    });
  });

  it("asks before it removes one, and says what is lost", async () => {
    const { fetch } = await openPage([AN], { "DELETE /api/customers/a1": reply(null, 204) });
    press("Xóa");
    const question = screen.getByRole("alertdialog", { name: "Xóa Anh An?" });
    // Over the page, with keeping it in focus: Enter removes nothing.
    expect(question).toHaveAttribute("aria-modal", "true");
    expect(within(question).getByRole("button", { name: "Giữ lại" })).toHaveFocus();
    expect(question).toHaveTextContent("Sẽ mất 2 tài khoản:");
    expect(
      within(question)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["0900000011 · Căn A", "0900000022"]);
    expect(question).toHaveTextContent("Mật khẩu đã lưu cũng mất, không lấy lại được.");
    expect(question).toHaveTextContent("Máy 2 đang dùng, xóa rồi sẽ không còn tài khoản để đặt.");
    fireEvent.click(within(question).getByRole("button", { name: "Giữ lại" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(requestsTo(fetch, "DELETE /api/customers/a1")).toBe(0);

    press("Xóa");
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Xóa" }));
    await waitFor(() => expect(requestsTo(fetch, "DELETE /api/customers/a1")).toBe(1));
    const [request] = fetch.mock.calls
      .map(([sentRequest]) => sentRequest)
      .filter((r) => r.method === "DELETE");
    expect(new URL(request!.url).search).toBe("?detach=true");
  });

  it("is kept with Escape, the keys staying in the question, and gives the focus back", async () => {
    const { fetch } = await openPage([BINH]);
    const trash = screen.getByRole("button", { name: "Xóa" });
    trash.focus();
    press("Xóa");
    const question = screen.getByRole("alertdialog", { name: "Xóa Chị Bình?" });
    expect(question).toHaveTextContent("Thông tin của khách cũng mất, không lấy lại được.");
    const keep = within(question).getByRole("button", { name: "Giữ lại" });
    const remove = within(question).getByRole("button", { name: "Xóa" });
    fireEvent.keyDown(keep, { key: "Tab", shiftKey: true });
    expect(remove).toHaveFocus();
    fireEvent.keyDown(remove, { key: "Tab" });
    expect(keep).toHaveFocus();
    fireEvent.click(question.parentElement!); // beside it: nothing
    expect(question).toBeVisible();

    fireEvent.keyDown(keep, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(trash).toHaveFocus();
    expect(fetch.mock.calls.every(([request]) => request.method === "GET")).toBe(true);
  });

  it("says why one was not removed", async () => {
    await openPage([AN], {
      "DELETE /api/customers/a1": reply({ error: "lock_held", detail: "running" }, 409),
    });
    press("Xóa");
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Xóa" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Đang có một lượt chạy khác. Hãy chờ nó xong rồi thử lại.",
    );
  });

  it("is worded in English too", async () => {
    await i18n.changeLanguage("en");
    renderApp(paths.customers, {
      "GET /api/status": reply(overview()),
      "GET /api/customers": reply([AN]),
    });
    expect(await screen.findByRole("button", { name: "Add customer" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Vinhomes accounts" })).toBeVisible();
    await i18n.changeLanguage("vi");
  });
});

describe("Management accounts", () => {
  it("adds one, its password in plain sight until it is saved", async () => {
    const { fetch } = await openPage([BINH], {
      "POST /api/customers/a2/accounts": reply(BINH, 201),
    });
    press("Thêm tài khoản");
    expect(screen.getByLabelText("Mật khẩu")).not.toHaveAttribute("type", "password");
    type("Số điện thoại", "0900000022");
    type("Mật khẩu", "mat-khau");
    type("Tên", "Căn C");
    press("Lưu");
    await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
    expect(await sent(fetch, "POST /api/customers/a2/accounts")).toEqual({
      phone: "0900000022",
      password: "mat-khau",
      label: "Căn C",
    });
    expect(document.body.innerHTML).not.toContain("mat-khau");
  });

  it("says why one was refused and keeps the form", async () => {
    await openPage([BINH], {
      "POST /api/customers/a2/accounts": reply({ error: "phone_taken", detail: "taken" }, 409),
    });
    press("Thêm tài khoản");
    type("Số điện thoại", "0900000022");
    type("Mật khẩu", "x");
    press("Lưu");
    expect(await screen.findByRole("alert")).toHaveTextContent("Số này đã có ở một khách.");
    expect(screen.getByLabelText("Số điện thoại")).toHaveValue("0900000022");
  });

  const LOGIN = reply({ phone: "0900000022", password: "cu" });

  it("fills the form with what is saved, and sends only what changed", async () => {
    const { fetch } = await openPage([AN], {
      "GET /api/customer-accounts/b2/login": LOGIN,
      "PUT /api/customer-accounts/b2": reply(AN),
    });
    expect(requestsTo(fetch, "GET /api/customer-accounts/b2/login")).toBe(0); // not before
    press("Sửa", 2);
    const form = await screen.findByRole("form");
    expect(
      [...form.querySelectorAll("label")].map((field) => [
        field.textContent,
        field.querySelector("input")?.value,
      ]),
    ).toEqual([
      ["Tên", ""],
      ["Số điện thoại", "0900000022"],
      ["Mật khẩu", "cu"],
    ]);
    type("Tên", "Căn D");
    press("Lưu");
    await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
    expect(await sent(fetch, "PUT /api/customer-accounts/b2")).toEqual({
      label: "Căn D",
      phone: null,
      password: null,
    });
    expect(screen.queryByDisplayValue("cu")).not.toBeInTheDocument(); // the password not kept

    press("Sửa", 2);
    await screen.findByRole("form");
    type("Số điện thoại", "0900000033");
    type("Mật khẩu", "moi");
    press("Lưu");
    await waitFor(() => expect(screen.queryByRole("form")).not.toBeInTheDocument());
    expect(await sent(fetch, "PUT /api/customer-accounts/b2")).toEqual({
      label: "",
      phone: "0900000033",
      password: "moi",
    });
    // Read anew each time: nothing keeps it.
    expect(requestsTo(fetch, "GET /api/customer-accounts/b2/login")).toBe(2);
  });

  it("asks for the whole login again once it is gone", async () => {
    await openPage([customer("a1", { accounts: [account("b1", { phone: null })] })], {
      "GET /api/customer-accounts/b1/login": reply({ phone: null, password: null }),
    });
    press("Sửa", 1);
    expect(await screen.findByLabelText("Số điện thoại")).toHaveValue("");
    expect(screen.getByLabelText("Số điện thoại")).toBeRequired();
    expect(screen.getByLabelText("Mật khẩu")).toBeRequired();
  });

  it("removes one after a question", async () => {
    const { fetch } = await openPage([AN], {
      "DELETE /api/customer-accounts/b2": reply(null, 204),
    });
    press("Xóa", 2); // the customer's, then one per account
    const question = screen.getByRole("alertdialog", { name: "Xóa 0900000022?" });
    expect(question).toHaveTextContent("Mật khẩu đã lưu cũng mất, không lấy lại được.");
    expect(question).not.toHaveTextContent("đang dùng");
    expect(within(question).queryByRole("listitem")).not.toBeInTheDocument(); // named above
    fireEvent.click(within(question).getByRole("button", { name: "Xóa" }));
    await waitFor(() => expect(requestsTo(fetch, "DELETE /api/customer-accounts/b2")).toBe(1));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });

  it("opens an account's form under it, and shuts it on a second press", async () => {
    await openPage([AN], {
      "GET /api/customer-accounts/b1/login": LOGIN,
    });
    press("Sửa", 1);
    const [first] = card("Anh An").getAllByRole("listitem");
    expect(await within(first!).findByRole("form")).toBeVisible();
    press("Sửa", 1);
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
  });

  it("opens one form at a time", async () => {
    await openPage();
    press("Thêm tài khoản");
    press("Sửa");
    expect(screen.getAllByRole("form")).toHaveLength(1);
  });
});

describe("the pages", () => {
  it("are a press apart in the header", async () => {
    await openPage();
    const pages = within(screen.getByRole("navigation", { name: "Trang" }));
    expect(pages.getByRole("link", { name: "Quản lý" })).toHaveAttribute("aria-current", "page");

    fireEvent.click(pages.getByRole("link", { name: "Đặt sân" }));

    expect(await screen.findByRole("region", { name: "Lần đặt tiếp theo" })).toBeInTheDocument();
    expect(pages.getByRole("link", { name: "Đặt sân" })).toHaveAttribute("aria-current", "page");
    expect(pages.getByRole("link", { name: "Quản lý" })).not.toHaveAttribute("aria-current");
  });
});

describe("Searching the customers", () => {
  const CHI = customer("a3", {
    name: "Nhóm Thuyền",
    accounts: [account("b3", { label: "BONBON", phone: "0912345678" })],
  });

  function search(text: string) {
    fireEvent.change(screen.getByRole("searchbox", { name: /^Tìm khách/ }), {
      target: { value: text },
    });
  }

  it("finds a customer by name without its marks, the first found shown", async () => {
    await openPage([AN, BINH, CHI]);

    search("thuyen");

    expect(listed()).toEqual(["[Nhóm Thuyền11 tài khoản]"]);
    expect(card("Nhóm Thuyền").getByText("0912345678")).toBeVisible();
  });

  it("finds an account by its name or whole phone number, and marks it", async () => {
    await openPage([AN, BINH, CHI]);

    search("bonbon");
    expect(listed()).toEqual(["[Nhóm Thuyền11 tài khoản]"]);

    search("0912 345 678");
    expect(listed()).toEqual(["[Nhóm Thuyền11 tài khoản]"]);
    expect(card("Nhóm Thuyền").getByRole("listitem").firstElementChild?.className).toMatch(/found/);
  });

  it("says when nothing matches", async () => {
    await openPage([AN, BINH, CHI]);

    search("không có ai");

    expect(screen.getAllByText("Không có khách nào khớp.").length).toBeGreaterThan(0);
  });
});

describe("An account's phone number", () => {
  it("shows whole and is copied with a press, with no quota on the customers' page", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await openPage([AN]);
    const row = within(card("Anh An").getAllByRole("listitem")[0]!);

    fireEvent.click(row.getByRole("button", { name: "Copy số điện thoại" }));

    expect(await row.findByText("Đã copy")).toBeVisible();
    expect(writeText).toHaveBeenCalledWith("0900000011");
    expect(row.queryByRole("button", { name: "Đọc lại hạn mức" })).not.toBeInTheDocument();
  });
});

describe("The customers' file", () => {
  const PLAN = {
    new_customers: ["Anh Cường"],
    changed_customers: [],
    new_accounts: ["0900000055"],
    changed_accounts: ["0900000011"],
    problems: [{ line: 5, code: "taken", phone: "0900000022", owner: "Anh An" }],
    applied: false,
  };

  it("downloads the customers, with the passwords once ticked", async () => {
    await openPage();
    press("Xuất / nhập file");

    const download = screen.getByRole("link", { name: /Tải file$/ });
    expect(download).toHaveAttribute("href", "/api/customers/file");
    fireEvent.click(screen.getByRole("checkbox", { name: "Kèm mật khẩu" }));

    expect(download).toHaveAttribute("href", "/api/customers/file?passwords=true");
    expect(screen.getByText(/^File có mật khẩu/)).toBeVisible();
    expect(screen.getByRole("link", { name: /Tải file mẫu/ })).toHaveAttribute(
      "href",
      "/api/customers/file/template",
    );
  });

  it("shows what a file changes, then imports it once asked", async () => {
    const { fetch } = await openPage([AN], { "POST /api/customers/file": reply(PLAN) });
    press("Xuất / nhập file");
    const file = new File(["x"], "khach.xlsx");

    fireEvent.change(screen.getByLabelText("Chọn file…"), { target: { files: [file] } });

    const plan = await screen.findByRole("status");
    expect(plan).toHaveTextContent("Thêm 1 khách: Anh Cường");
    expect(plan).toHaveTextContent("Cập nhật 1 tài khoản: 0900000011");
    expect(plan).toHaveTextContent("Dòng 5: số 0900000022 đang là tài khoản của Anh An");
    const first = fetch.mock.calls
      .map(([request]) => request)
      .find((request) => request.method === "POST");
    expect(first?.url).toMatch(/\/api\/customers\/file\?apply=false$/);

    press("Nhập");

    await waitFor(() => expect(requestsTo(fetch, "POST /api/customers/file")).toBe(2));
    const second = fetch.mock.calls
      .map(([request]) => request)
      .filter((request) => request.method === "POST")
      .at(-1);
    expect(second?.url).toMatch(/apply=true$/);
  });
});
