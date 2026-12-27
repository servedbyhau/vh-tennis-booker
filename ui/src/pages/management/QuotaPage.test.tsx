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

const TITLE = "Đọc hạn mức nhiều tài khoản trên Máy 1";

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
  const board = within(await screen.findByRole("region", { name: TITLE }));
  return Object.assign(board, app);
}

/** The words of each row of the accounts, its head first. */
function rows(board: Awaited<ReturnType<typeof openQuota>>) {
  return board.getAllByRole("row").map((row) => row.textContent);
}

describe("The Quota page", () => {
  it("lists every customer's accounts with what each has left and when it was read", async () => {
    const board = await openQuota();

    expect(screen.getByRole("heading", { level: 1, name: "Hạn mức" })).toBeInTheDocument();
    expect(rows(board)).toEqual([
      "ChọnTài khoảnMáyTháng 10/2026Đọc lúcTrạng thái",
      "Anh An · Căn A0900000011Máy 1Tennis còn 6/8 · Pickleball còn 1/806:03 T5 15/10",
      "Anh An · Căn Bchưa lưu mật khẩu–Tennis còn 0/821:06 T4 14/10",
      "Chị Bình · Căn C0912345678–Tennis còn 7/806:03 T5 15/10",
    ]);
    expect(board.getByRole("checkbox", { name: "Anh An · Căn B" })).toBeDisabled();
  });

  it("marks an account whose saved password the app refused", async () => {
    const [first, second] = READ;
    const refused = { ...second!.accounts[0]!, login_refused_at: "2026-10-15T01:09:20" };
    const board = await openQuota({
      "GET /api/customers": reply([first, { ...second!, accounts: [refused] }]),
    });

    const row = within(board.getByRole("row", { name: /Chị Bình · Căn C/ }));
    expect(
      row.getByTitle(/^App Vinhomes báo sai mật khẩu đã lưu lúc 01:09 T5 15\/10/),
    ).toHaveTextContent(/^Sai mật khẩu/);
  });

  it("shows another month's, or that it was not read", async () => {
    const board = await openQuota();
    const picker = within(screen.getByRole("group", { name: "Tháng" }));

    fireEvent.click(picker.getByRole("button", { name: "Tháng trước" }));

    expect(rows(board).slice(1)).toEqual([
      "Anh An · Căn A0900000011Máy 1chưa đọc–",
      "Anh An · Căn Bchưa lưu mật khẩu–chưa đọc–",
      "Chị Bình · Căn C0912345678–Tennis còn 0/806:03 T5 15/10",
    ]);
  });

  it("picks those on no machine or not full, and none", async () => {
    const board = await openQuota();

    fireEvent.click(board.getByRole("button", { name: "Không gắn máy (1)" }));
    expect(board.getByRole("checkbox", { name: "Chị Bình · Căn C" })).toBeChecked();
    expect(board.getByRole("checkbox", { name: "Anh An · Căn A" })).not.toBeChecked();

    fireEvent.click(board.getByRole("button", { name: "Chưa hết (2)" }));
    expect(board.getByRole("checkbox", { name: "Anh An · Căn A" })).toBeChecked();
    expect(board.getByText("Đã chọn 2 tài khoản, khoảng 2 phút")).toBeVisible();

    fireEvent.click(board.getByRole("button", { name: "Bỏ chọn" }));
    expect(board.getByRole("button", { name: "Đọc hạn mức (0)" })).toBeDisabled();
  });

  it("reads the accounts ticked in one go, and shows how each goes", async () => {
    const board = await openQuota({
      "POST /api/machines/quota": reply(
        quotaTask([
          ["b1", "running"],
          ["b3", "waiting"],
        ]),
        202,
      ),
    });
    fireEvent.click(board.getByRole("checkbox", { name: "Chị Bình · Căn C" }));
    fireEvent.click(board.getByRole("checkbox", { name: "Anh An · Căn A" }));

    fireEvent.click(board.getByRole("button", { name: "Đọc hạn mức (2)" }));

    expect(await board.findByText("Đã đọc 0/2 tài khoản")).toBeVisible();
    expect(board.getByText("Chờ đọc")).toBeVisible();
    expect(board.getByRole("checkbox", { name: "Chị Bình · Căn C" })).toBeDisabled();
    expect(board.getByRole("button", { name: "Tất cả (2)" })).toBeDisabled();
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
    fireEvent.click(board.getByRole("button", { name: "Dừng" }));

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
    fireEvent.click(board.getByRole("checkbox", { name: "Chị Bình · Căn C" }));
    fireEvent.click(board.getByRole("button", { name: "Đọc hạn mức (1)" }));
    await waitFor(() => expect(requestsTo(board.fetch, "POST /api/machines/quota")).toBe(1));

    expect(await board.findByText("Xong: 1 đọc được, 1 lỗi", {}, { timeout: 4000 })).toBeVisible();
    expect(board.getByText("Đã dừng, chưa đọc")).toBeVisible();
    fireEvent.click(board.getByRole("button", { name: "Đọc lại 1 tài khoản lỗi" }));
    await waitFor(() => expect(requestsTo(board.fetch, "POST /api/machines/quota")).toBe(2));
    expect((await bodiesTo(board.fetch, "POST /api/machines/quota"))[1]).toEqual({
      account_ids: ["b3"],
    });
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

  it("breaks no accessibility rule", async () => {
    await openQuota();
    await expectNoAxeViolations();
  });
});
