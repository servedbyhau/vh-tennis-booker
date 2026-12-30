import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { paths } from "../../paths";
import { renderApp } from "../../test/app";
import { expectNoAxeViolations } from "../../test/axe";
import { type Reply, bodiesTo, reply, requestsTo } from "../../test/backend";
import { IDLE_QUOTA, account, customer, quotaRead, quotaTask } from "../../test/customers";
import { overview } from "../../test/overview";
import { settings } from "../../test/settings";

/** Two customers' accounts with their quota read in October, and September for one. */
const READ = [
  customer("a1", {
    name: "Anh An",
    accounts: [
      account("b1", { device: 0, quota: [quotaRead("tennis", 2), quotaRead("pickleball", 7)] }),
      account("b2", {
        label: "Căn B",
        phone: null,
        device: null,
        quota: [{ ...quotaRead("tennis", 8), read_at: "2026-10-14T21:06:00.000" }],
      }),
    ],
  }),
  customer("a2", {
    name: "Chị Bình",
    accounts: [
      account("b3", {
        label: "Căn C",
        phone: "0912345678",
        quota: [quotaRead("tennis", 1), { ...quotaRead("tennis", 8, "2026-09"), pending: 0 }],
      }),
    ],
  }),
];

const BOARD = "Hạn mức các tài khoản";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 15, 9, 30));
});

afterEach(() => {
  vi.useRealTimers();
});

/** Open the Quota page at `address`: its accounts, and the stand-in fetch. */
async function openQuota(extra: Record<string, Reply> = {}, address: string = paths.quota) {
  const app = renderApp(address, {
    "GET /api/status": reply(overview()),
    "GET /api/settings": reply(settings()),
    "GET /api/customers": reply(READ),
    "GET /api/machines/quota": reply(IDLE_QUOTA),
    ...extra,
  });
  const board = within(await screen.findByRole("region", { name: BOARD }));
  return Object.assign(board, app);
}

/**
 * The words an element shows, those for screen readers alone left out, one space apart; a quota's
 * mark as "[full]" (a lock) or "[few]" (a warning).
 */
function seen(element: Element): string {
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll(".visually-hidden").forEach((hidden) => hidden.remove());
  copy.querySelectorAll("[class*='_full_'], [class*='_few_']").forEach((mark) => {
    expect(mark.querySelector("svg")).not.toBeNull();
    mark.replaceWith(mark.className.includes("_full_") ? "[full]" : "[few]");
  });
  const words: string[] = [];
  const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const text = (node.textContent ?? "").trim();
    if (text !== "") {
      words.push(text);
    }
  }
  return words.join(" ");
}

/** What each customer's cards show, customer by customer. */
function cards(board: Awaited<ReturnType<typeof openQuota>>): Record<string, string[]> {
  return Object.fromEntries(
    board
      .getAllByRole("region")
      .map((group): [string, string[]] => [
        group.getAttribute("aria-label") ?? "",
        within(group).getAllByRole("listitem").map(seen),
      ]),
  );
}

/** The card of the account `name` of `customer`. */
function card(board: Awaited<ReturnType<typeof openQuota>>, customer: string, name: string) {
  return within(
    within(board.getByRole("region", { name: customer }))
      .getByText(name)
      .closest("li")!,
  );
}

/** Choose `option` in the filter `name`. */
function choose(board: Awaited<ReturnType<typeof openQuota>>, name: string, option: string) {
  fireEvent.click(board.getByRole("button", { name: new RegExp(` ${name}$`) }));
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: option }));
}

/** Press "Chọn nhiều". */
function startChoosing(board: Awaited<ReturnType<typeof openQuota>>) {
  fireEvent.click(board.getByRole("button", { name: "Chọn nhiều" }));
}

/** The bar at the foot, of the accounts chosen and the read going on. */
function foot(board: Awaited<ReturnType<typeof openQuota>>) {
  return within(board.getByRole("group", { name: "Tài khoản đã chọn" }));
}

/** Read the accounts chosen: press the button, then answer the question. */
function read(board: Awaited<ReturnType<typeof openQuota>>, count: number) {
  fireEvent.click(foot(board).getByRole("button", { name: "Đọc hạn mức" }));
  const question = screen.getByRole("alertdialog", { name: `Đọc hạn mức ${count} tài khoản?` });
  fireEvent.click(within(question).getByRole("button", { name: "Đọc" }));
}

describe("The Quota page", () => {
  it("shows an account without a name by its phone number once", async () => {
    const board = await openQuota({
      "GET /api/customers": reply([
        customer("a1", {
          name: "Anh An",
          accounts: [account("b1", { label: "", quota: [quotaRead("tennis", 2)] })],
        }),
      ]),
    });

    expect(cards(board)).toEqual({ "Anh An": ["0900000011 6 /8"] });
  });

  it("shows each customer's accounts as cards with their phone and what each has left", async () => {
    const board = await openQuota();

    expect(screen.getByRole("heading", { level: 1, name: "Hạn mức" })).toBeInTheDocument();
    expect(cards(board)).toEqual({
      "Anh An": ["Căn A 0900000011 6 /8", "Căn B 0 /8 [full]"],
      "Chị Bình": ["Căn C 0912345678 7 /8"],
    });
    expect(
      card(board, "Anh An", "Căn A").getByText(/^Tennis còn 6\/8\. đã dùng 2\/8/),
    ).toBeVisible();
    // Căn B has no saved password; its month is full until a ticket is cancelled, which a lock
    // shows as it shows one full for good, why on hover.
    expect(card(board, "Anh An", "Căn B").getByTitle("Chưa lưu mật khẩu")).toBeVisible();
    expect(card(board, "Anh An", "Căn B").getByText(/\. Tạm hết: Đã dùng 8\/8/)).toBeVisible();
    expect(card(board, "Anh An", "Căn B").getAllByTitle(/^Tạm hết: /)).toHaveLength(2);
    // Nothing to tick until "Chọn nhiều", nor a bar at the foot.
    expect(board.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(board.queryByRole("group", { name: "Tài khoản đã chọn" })).not.toBeInTheDocument();
  });

  it("shows another sport, and another month's or that it was not read", async () => {
    const board = await openQuota();

    // Every sport of the machines' subdivision, machine 1's first chosen.
    fireEvent.click(board.getByRole("button", { name: / Môn$/ }));
    expect(
      within(screen.getByRole("listbox"))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual([
      "Tennis",
      "Đa năng",
      "Bóng chuyền",
      "Bóng bàn",
      "Bóng rổ",
      "Bóng đá",
      "Pickleball",
      "Cầu lông",
    ]);
    fireEvent.click(
      within(screen.getByRole("listbox")).getByRole("option", { name: "Pickleball" }),
    );
    // Căn B's month was read without a pickleball ticket: none used.
    expect(cards(board)["Anh An"]).toEqual(["Căn A 0900000011 1 /8 [few]", "Căn B 8 /8"]);
    expect(
      card(board, "Anh An", "Căn A").getAllByTitle(/^Chỉ còn 1 lượt, không đủ cho 2 slot/),
    ).toHaveLength(2);

    choose(board, "Môn", "Tennis");
    fireEvent.click(
      within(screen.getByRole("group", { name: "Tháng" })).getByRole("button", {
        name: "Tháng trước",
      }),
    );
    expect(cards(board)).toEqual({
      "Anh An": ["Căn A 0900000011 –", "Căn B –"],
      "Chị Bình": ["Căn C 0912345678 0 /8 [full]"],
    });
    expect(card(board, "Anh An", "Căn A").getByText("Chưa đọc tháng này")).toBeInTheDocument();
    // A month used up for good is not read again.
    expect(
      card(board, "Chị Bình", "Căn C").getByText(/^Tennis còn 0\/8\. Hết hẳn: /),
    ).toBeVisible();
    startChoosing(board);
    expect(board.getByRole("checkbox", { name: "Chị Bình · Căn C" })).toBeDisabled();
    // The sport the numbers are of shows even when the month read one alone.
    expect(board.getByRole("button", { name: / Môn$/ })).toHaveTextContent("Tennis");
  });

  it("marks an account whose saved password the app refused, and does not read it", async () => {
    const [first, second] = READ;
    const refused = { ...second!.accounts[0]!, login_refused_at: "2026-10-15T01:09:20" };
    const board = await openQuota({
      "GET /api/customers": reply([first, { ...second!, accounts: [refused] }]),
    });

    expect(
      card(board, "Chị Bình", "Căn C").getByTitle(
        /^App Vinhomes báo sai mật khẩu đã lưu lúc 01:09 T5 15\/10/,
      ),
    ).toHaveTextContent(/^Sai mật khẩu/);
    startChoosing(board);
    expect(board.getByRole("checkbox", { name: "Chị Bình · Căn C" })).toBeDisabled();
  });

  it("filters by customer and by what is left", async () => {
    const board = await openQuota();

    choose(board, "Tài khoản", "Không gắn máy");
    expect(Object.keys(cards(board))).toEqual(["Anh An", "Chị Bình"]);
    expect(cards(board)["Anh An"]).toEqual(["Căn B 0 /8 [full]"]);

    choose(board, "Tài khoản", "Chưa full");
    expect(cards(board)).toEqual({
      "Anh An": ["Căn A 0900000011 6 /8"],
      "Chị Bình": ["Căn C 0912345678 7 /8"],
    });

    choose(board, "Khách", "Chị Bình");
    expect(Object.keys(cards(board))).toEqual(["Chị Bình"]);

    choose(board, "Tài khoản", "Không gắn máy");
    choose(board, "Khách", "Anh An");
    choose(board, "Tài khoản", "Chưa full");
    choose(board, "Khách", "Mọi khách");
    choose(board, "Tài khoản", "Mọi tài khoản");
    expect(board.getAllByRole("listitem")).toHaveLength(3);
  });

  it("chooses accounts by pressing their cards, or every one shown, and lets them go", async () => {
    const board = await openQuota();
    startChoosing(board);

    expect(board.getByRole("button", { name: "Chọn nhiều" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // Căn B has no saved password: it cannot be read.
    expect(board.getByRole("checkbox", { name: "Anh An · Căn B" })).toBeDisabled();
    fireEvent.click(board.getByRole("checkbox", { name: "Anh An · Căn A" }));
    expect(board.getByRole("checkbox", { name: "Anh An · Căn A" })).toBeChecked();
    expect(foot(board).getByText("1 tài khoản · 1 khách")).toBeVisible();

    fireEvent.click(board.getByRole("button", { name: "Chọn tất cả" }));
    expect(board.getByRole("checkbox", { name: "Chị Bình · Căn C" })).toBeChecked();
    expect(foot(board).getByText("2 tài khoản · 2 khách")).toBeVisible();
    expect(board.getByRole("button", { name: "Chọn tất cả" })).toBeDisabled();

    fireEvent.click(foot(board).getByRole("button", { name: "Bỏ chọn" }));
    expect(board.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(board.queryByRole("group", { name: "Tài khoản đã chọn" })).not.toBeInTheDocument();

    // Choosing starts again with none chosen; Escape ends it.
    startChoosing(board);
    expect(board.getByRole("checkbox", { name: "Anh An · Căn A" })).not.toBeChecked();
    fireEvent.click(board.getByRole("checkbox", { name: "Anh An · Căn A" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(board.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("asks before reading, then reads the accounts chosen and shows how each goes", async () => {
    const board = await openQuota({
      "POST /api/machines/quota": reply(
        quotaTask([
          ["b3", "waiting"],
          ["b1", "running"],
        ]),
        202,
      ),
    });
    startChoosing(board);
    fireEvent.click(board.getByRole("checkbox", { name: "Chị Bình · Căn C" }));
    fireEvent.click(board.getByRole("checkbox", { name: "Anh An · Căn A" }));

    fireEvent.click(foot(board).getByRole("button", { name: "Đọc hạn mức" }));
    const question = screen.getByRole("alertdialog", { name: "Đọc hạn mức 2 tài khoản?" });
    expect(question).toHaveTextContent(/đăng xuất các tài khoản này ở máy hoặc điện thoại khác/);
    expect(question).toHaveTextContent("Khoảng 2 phút.");
    fireEvent.click(within(question).getByRole("button", { name: "Thôi" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(requestsTo(board.fetch, "POST /api/machines/quota")).toBe(0);
    expect(board.getByRole("checkbox", { name: "Anh An · Căn A" })).toBeChecked();

    read(board, 2);

    expect(await foot(board).findByText("Đã đọc 0/2 tài khoản")).toBeVisible();
    expect(card(board, "Chị Bình", "Căn C").getByTitle("Chờ đọc")).toBeVisible();
    // Nothing is chosen while a read goes on.
    expect(board.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(board.getByRole("button", { name: "Chọn nhiều" })).toBeDisabled();
    expect(await bodiesTo(board.fetch, "POST /api/machines/quota")).toEqual([
      { account_ids: ["b3", "b1"] },
    ]);
  });

  it("shows a read going on, and stops it after its account", async () => {
    const board = await openQuota({
      "GET /api/machines/quota": reply(
        quotaTask([
          ["b1", "done"],
          ["b3", "running"],
        ]),
      ),
      "POST /api/machines/quota/stop": reply(null, 204),
    });

    expect(await board.findByText("Đã đọc 1/2 tài khoản")).toBeVisible();
    expect(card(board, "Anh An", "Căn A").getByTitle("Đã đọc lại hạn mức.")).toBeVisible();
    fireEvent.click(foot(board).getByRole("button", { name: "Dừng" }));

    expect(
      await board.findByRole("button", { name: "Sẽ dừng sau tài khoản đang đọc…" }),
    ).toBeDisabled();
    expect(requestsTo(board.fetch, "POST /api/machines/quota/stop")).toBe(1);
    // Each account done is read again on the page.
    await waitFor(() => expect(requestsTo(board.fetch, "GET /api/customers")).toBeGreaterThan(1));
  });

  it("says how a read ended, and offers the failed ones again", async () => {
    const ended = quotaTask(
      [
        ["b1", "done"],
        ["b3", "failed", "Stopped by the user"],
      ],
      1,
    );
    const board = await openQuota({
      "GET /api/machines/quota": reply(ended),
      "POST /api/machines/quota": reply(quotaTask([["b3", "running"]]), 202),
    });
    // Started on this page: once over, how it ended still shows.
    startChoosing(board);
    fireEvent.click(board.getByRole("checkbox", { name: "Chị Bình · Căn C" }));
    read(board, 1);
    await waitFor(() => expect(requestsTo(board.fetch, "POST /api/machines/quota")).toBe(1));

    expect(await board.findByText("Xong: 1 đọc được, 1 lỗi", {}, { timeout: 4000 })).toBeVisible();
    expect(card(board, "Chị Bình", "Căn C").getByTitle("Đã dừng, chưa đọc")).toBeVisible();
    fireEvent.click(foot(board).getByRole("button", { name: "Đọc lại 1 tài khoản lỗi" }));
    await waitFor(() => expect(requestsTo(board.fetch, "POST /api/machines/quota")).toBe(2));
    expect((await bodiesTo(board.fetch, "POST /api/machines/quota"))[1]).toEqual({
      account_ids: ["b3"],
    });
  });

  it("reads nothing in the time before the morning booking, and says why", async () => {
    vi.setSystemTime(new Date(2026, 9, 15, 5, 20)); // half an hour before the 05:50 wake time
    const board = await openQuota();

    expect(
      await board.findByText("Tạm khóa từ 05:20 đến 06:05: lượt đặt sân buổi sáng dùng máy"),
    ).toBeVisible();
    expect(board.getByRole("button", { name: "Chọn nhiều" })).toBeDisabled();
  });

  it("says an account was left when the read stopped before the morning booking", async () => {
    const board = await openQuota({
      "GET /api/machines/quota": reply(
        quotaTask([
          ["b1", "done"],
          ["b3", "failed", "Stopped before the scheduled run"],
        ]),
      ),
    });

    expect(
      await card(board, "Chị Bình", "Căn C").findByTitle("Dừng trước giờ đặt sân sáng, chưa đọc"),
    ).toBeVisible();
  });

  it("says where to add accounts when there are none", async () => {
    renderApp(paths.quota, {
      "GET /api/status": reply(overview()),
      "GET /api/settings": reply(settings()),
      "GET /api/customers": reply([customer("a1")]),
      "GET /api/machines/quota": reply(IDLE_QUOTA),
    });

    expect(
      await screen.findByText("Chưa có tài khoản nào. Thêm khách và tài khoản ở trang Khách."),
    ).toBeVisible();
  });

  it("breaks no accessibility rule, nor while choosing", async () => {
    const board = await openQuota();
    await expectNoAxeViolations();

    startChoosing(board);
    fireEvent.click(board.getByRole("checkbox", { name: "Anh An · Căn A" }));
    await expectNoAxeViolations();
  });
});
