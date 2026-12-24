import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { QuotaReading } from "../../api/types";
import { paths } from "../../paths";
import { renderApp } from "../../test/app";
import { expectNoAxeViolations } from "../../test/axe";
import { type Reply, reply, requestsTo } from "../../test/backend";
import { account, customer } from "../../test/customers";
import { overview } from "../../test/overview";
import { settings } from "../../test/settings";

function read(sport: string, used: number, month = "2026-10"): QuotaReading {
  const utility = { tennis: "Sân Tennis", pickleball: "Sân Pickleball" }[sport] ?? sport;
  return {
    utility,
    sport,
    month,
    used,
    month_limit: 8,
    pending: null,
    read_at: "2026-10-15T06:03:10.000",
  };
}

const CUSTOMERS = [
  customer("a1", {
    name: "Anh An",
    accounts: [
      account("b1", { device: 0, quota: [read("tennis", 2), read("pickleball", 7)] }),
      account("b2", { label: "Căn B", phone: null, device: null, quota: [read("tennis", 8)] }),
    ],
  }),
  customer("a2", {
    name: "Chị Bình",
    accounts: [account("b3", { label: "Căn C", phone: "0912345678", quota: [read("tennis", 1)] })],
  }),
];

async function open(extra: Record<string, Reply> = {}, address: string = paths.quota) {
  const app = renderApp(address, {
    "GET /api/status": reply(overview()),
    "GET /api/settings": reply(settings()),
    "GET /api/customers": reply(CUSTOMERS),
    ...extra,
  });
  const board = within(await screen.findByRole("region", { name: /^(Anh An|Chị Bình)$/ }));
  return Object.assign(board, { fetch: app.fetch });
}

/** The customers listed, the one shown in brackets. */
function listed() {
  return within(screen.getByRole("navigation", { name: "Khách hàng" }))
    .getAllByRole("button")
    .map((item) =>
      item.getAttribute("aria-current") === "true" ? `[${item.textContent}]` : item.textContent,
    );
}

describe("Quota board", () => {
  it("shows the first customer's accounts with what each booked of a sport, locked at the limit", async () => {
    const board = await open();

    const rows = board.getAllByRole("row").map((row) => row.textContent);
    expect(rows).toEqual([
      "Tài khoảnTennisPickleballĐọc lại hạn mức",
      "Căn A09000000112/87/8",
      "Căn BTạm hết (Đã dùng 8/8, nhưng còn vé có thể được hủy hoặc hoàn do mưa: khi đó tự mở lại. Đọc lúc 06:03 T5 15/10)–",
    ]);
    // No machine column; read again on machine 1, for each account with a saved password.
    expect(board.queryByText("Máy")).not.toBeInTheDocument();
    expect(board.getAllByRole("button", { name: /^Đọc lại hạn mức trên/ })).toHaveLength(1);
    expect(board.getByRole("button", { name: /^Đọc lại hạn mức trên/ })).toHaveAccessibleName(
      "Đọc lại hạn mức trên Máy 1: máy đăng nhập tài khoản này (app sẽ đăng xuất nó ở máy hoặc điện thoại khác), rồi đăng nhập lại tài khoản của máy",
    );
  });

  it("marks the customers running out, and shows the one pressed", async () => {
    await open();
    expect(listed()).toEqual([
      "[Anh AnCó tài khoản sắp hết hạn mức22 tài khoản]",
      "Chị Bình11 tài khoản",
    ]);

    fireEvent.click(screen.getByRole("button", { name: /^Chị Bình/ }));

    const board = within(await screen.findByRole("region", { name: "Chị Bình" }));
    expect(board.getAllByRole("row").map((row) => row.textContent)).toEqual([
      "Tài khoảnTennisĐọc lại hạn mức",
      "Căn C09123456781/8",
    ]);
  });

  it("opens on the customer in the address, and finds one by an account's phone number", async () => {
    await open({}, `${paths.quota}?customer=a2`);
    expect(screen.getByRole("region", { name: "Chị Bình" })).toBeInTheDocument();

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "0900 0000 11" } });

    expect(listed()).toEqual(["[Anh AnCó tài khoản sắp hết hạn mức22 tài khoản]"]);
  });
});

describe("How fresh the reads are", () => {
  it("says when each account was read in full, or that a read failed since", async () => {
    const accounts = [
      account("b1", { quota: [read("tennis", 2)], read_at: "2026-10-15T06:03:10.000" }),
      account("b2", {
        label: "Căn B",
        quota: [{ ...read("tennis", 8), pending: 0 }],
        read_at: "2026-10-14T21:06:00.000",
        not_read_at: "2026-10-15T21:07:00.000",
        not_read_reason: "MuMu 0 did not answer",
      }),
    ];
    const board = await open({
      "GET /api/customers": reply([customer("a1", { accounts })]),
    });

    expect(board.getByText("Đọc đủ lúc 06:03 T5 15/10")).toBeInTheDocument();
    const failed = board.getByText("Chưa đọc được từ 21:07 T5 15/10");
    expect(failed.closest("span")).toHaveAttribute("title", "MuMu 0 did not answer");
    // Every booking used and none to be cancelled: used up for good.
    expect(board.getByTitle(/^Đã dùng hết 8 lượt/)).toHaveTextContent(/^Hết hẳn/);
  });
});

describe("The tickets of the month", () => {
  it("lists an account's tickets of the month with each status they took", async () => {
    const tickets = [
      {
        code: "1001",
        utility: "Sân Tennis",
        court: "S6 - Sân tennis",
        play_date: "2026-10-16",
        slot: "18:00 - 19:00",
        status: "cancelled",
        status_text: "Đã hủy",
        created_at: "2026-10-14T06:00",
        seen_at: "2026-10-15T21:05:00.000",
        changes: [
          {
            status_from: null,
            status: "registered",
            status_text: "Đã đăng ký",
            seen_at: "2026-10-14T06:01:00.000",
          },
          {
            status_from: "registered",
            status: "cancelled",
            status_text: "Đã hủy",
            seen_at: "2026-10-15T21:05:00.000",
          },
        ],
      },
    ];
    const board = await open({
      "GET /api/customer-accounts/b1/tickets": reply(tickets),
    });
    const [first] = board.getAllByRole("button", { name: "Vé trong tháng" });

    fireEvent.click(first!);

    const list = await board.findByRole("list", { name: "Vé trong tháng" });
    // The slot and court written as everywhere else, not as the app writes them.
    expect(within(list).getByText("18:00–19:00 · Tennis S6")).toBeVisible();
    const changes = within(list).getByRole("list", { name: "Trạng thái của vé 1001" });
    expect(
      within(changes)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Đã đăng ký 06:01 T4 14/10", "Đã hủy 21:05 T5 15/10"]);
    expect(first).toHaveAttribute("aria-expanded", "true");
    const asked = board.fetch.mock.calls.map(([request]) => new URL(request.url));
    expect(asked.find((url) => url.pathname.endsWith("/tickets"))?.search).toBe("?month=2026-10");
  });

  it("says when the month has none", async () => {
    const board = await open({ "GET /api/customer-accounts/b1/tickets": reply([]) });

    fireEvent.click(board.getAllByRole("button", { name: "Vé trong tháng" })[0]!);

    expect(await board.findByText("Tài khoản chưa có vé nào trong tháng này.")).toBeInTheDocument();
  });
});

/** The quota read before any: nothing going on. */
const IDLE = { code: null, account_id: null, items: [], machine: null, running: false };

/** The JSON bodies of the requests sent to "METHOD /path". */
async function bodies(fetch: Awaited<ReturnType<typeof open>>["fetch"], key: string) {
  const sent = fetch.mock.calls
    .map(([request]) => request)
    .filter((request) => `${request.method} ${new URL(request.url).pathname}` === key);
  return Promise.all(sent.map((request) => request.clone().json() as Promise<unknown>));
}

/** A quota read's state: accounts `keys`, each in its state, going on unless `exit` is given. */
function task(items: [string, string, string?][], exit: number | null = null) {
  return {
    code: null,
    account_id: null,
    items: items.map(([key, state, reason]) => ({ key, state, reason: reason ?? null })),
    machine: 0,
    started_at: "2026-10-15T09:30:00",
    running: exit === null,
    exit_code: exit,
  };
}

describe("Reading a quota again", () => {
  it("reads the quota of an account again on machine 1, and says when it is done", async () => {
    const board = await open({
      "POST /api/machines/quota": reply(task([["b1", "running"]]), 202),
      "GET /api/machines/quota": reply(task([["b1", "done"]], 0)),
    });

    fireEvent.click(board.getByRole("button", { name: /^Đọc lại hạn mức trên/ }));

    expect(await board.findByText("Đã đọc lại hạn mức.", {}, { timeout: 4000 })).toBeVisible();
    expect(await bodies(board.fetch, "POST /api/machines/quota")).toEqual([
      { account_ids: ["b1"] },
    ]);
    await waitFor(() => expect(requestsTo(board.fetch, "GET /api/customers")).toBeGreaterThan(1));
  });

  it("says why when it is refused", async () => {
    const board = await open({
      "POST /api/machines/quota": reply({ error: "lock_held", detail: "busy" }, 409),
      "GET /api/machines/quota": reply(IDLE),
    });

    fireEvent.click(board.getByRole("button", { name: /^Đọc lại hạn mức trên/ }));

    expect(
      await board.findByText("Đang có một lượt chạy khác. Hãy chờ nó xong rồi thử lại."),
    ).toBeVisible();
  });
});

describe("Checking several accounts", () => {
  const TITLE = "Đọc hạn mức nhiều tài khoản trên Máy 1";

  async function openBatch(extra: Record<string, Reply> = {}) {
    const board = await open({ "GET /api/machines/quota": reply(IDLE), ...extra });
    fireEvent.click(board.getByRole("button", { name: "Đọc nhiều tài khoản" }));
    const batch = within(await screen.findByRole("region", { name: TITLE }));
    return Object.assign(batch, { fetch: board.fetch });
  }

  it("lists every customer's accounts, and picks those on no machine or not full", async () => {
    const batch = await openBatch();

    expect(batch.getAllByRole("row").map((row) => row.textContent)).toEqual([
      "ChọnTài khoảnMáyTháng 10/2026Trạng thái",
      "Anh An · Căn A0900000011Máy 1Tennis 2/8 · Pickleball 7/8",
      "Anh An · Căn Bchưa lưu mật khẩu–Tennis 8/8",
      "Chị Bình · Căn C0912345678–Tennis 1/8",
    ]);
    expect(batch.getByRole("checkbox", { name: "Anh An · Căn B" })).toBeDisabled();

    fireEvent.click(batch.getByRole("button", { name: "Không gắn máy (1)" }));
    expect(batch.getByRole("checkbox", { name: "Chị Bình · Căn C" })).toBeChecked();
    expect(batch.getByRole("checkbox", { name: "Anh An · Căn A" })).not.toBeChecked();

    fireEvent.click(batch.getByRole("button", { name: "Chưa hết (2)" }));
    expect(batch.getByRole("checkbox", { name: "Anh An · Căn A" })).toBeChecked();
    expect(batch.getByText("Đã chọn 2 tài khoản, khoảng 2 phút")).toBeVisible();

    fireEvent.click(batch.getByRole("button", { name: "Bỏ chọn" }));
    expect(batch.getByRole("button", { name: "Đọc hạn mức (0)" })).toBeDisabled();
  });

  it("reads the accounts ticked in one go, and shows how each goes", async () => {
    const batch = await openBatch({
      "POST /api/machines/quota": reply(
        task([
          ["b1", "running"],
          ["b3", "waiting"],
        ]),
        202,
      ),
    });
    fireEvent.click(batch.getByRole("checkbox", { name: "Chị Bình · Căn C" }));
    fireEvent.click(batch.getByRole("checkbox", { name: "Anh An · Căn A" }));

    fireEvent.click(batch.getByRole("button", { name: "Đọc hạn mức (2)" }));

    expect(await batch.findByText("Đã đọc 0/2 tài khoản")).toBeVisible();
    expect(batch.getByText("Chờ đọc")).toBeVisible();
    expect(batch.getByRole("checkbox", { name: "Chị Bình · Căn C" })).toBeDisabled();
    expect(await bodies(batch.fetch, "POST /api/machines/quota")).toEqual([
      { account_ids: ["b3", "b1"] },
    ]);
  });

  it("shows a read of several going on by itself, and stops it after its account", async () => {
    const app = renderApp(paths.quota, {
      "GET /api/status": reply(overview()),
      "GET /api/settings": reply(settings()),
      "GET /api/customers": reply(CUSTOMERS),
      "GET /api/machines/quota": reply(
        task([
          ["b1", "done"],
          ["b3", "running"],
        ]),
      ),
      "POST /api/machines/quota/stop": reply(null, 204),
    });
    const batch = within(await screen.findByRole("region", { name: TITLE }));

    expect(await batch.findByText("Đã đọc 1/2 tài khoản")).toBeVisible();
    expect(batch.queryByRole("button", { name: "Đóng" })).not.toBeInTheDocument();
    fireEvent.click(batch.getByRole("button", { name: "Dừng" }));

    expect(
      await batch.findByRole("button", { name: "Sẽ dừng sau tài khoản đang đọc…" }),
    ).toBeDisabled();
    expect(requestsTo(app.fetch, "POST /api/machines/quota/stop")).toBe(1);
  });

  it("says how a read of several ended, and offers the failed ones again", async () => {
    const ended = task(
      [
        ["b1", "done"],
        ["b3", "failed", "Stopped by the user"],
      ],
      1,
    );
    const batch = await openBatch({
      "GET /api/machines/quota": reply(ended),
      "POST /api/machines/quota": reply(task([["b3", "running"]]), 202),
    });
    // Started on this page: once over, how it ended still shows.
    fireEvent.click(batch.getByRole("checkbox", { name: "Chị Bình · Căn C" }));
    fireEvent.click(batch.getByRole("button", { name: "Đọc hạn mức (1)" }));
    await waitFor(() => expect(requestsTo(batch.fetch, "POST /api/machines/quota")).toBe(1));

    expect(await batch.findByText("Xong: 1 đọc được, 1 lỗi", {}, { timeout: 4000 })).toBeVisible();
    expect(batch.getByText("Đã dừng, chưa đọc")).toBeVisible();
    fireEvent.click(batch.getByRole("button", { name: "Đọc lại 1 tài khoản lỗi" }));
    await waitFor(() => expect(requestsTo(batch.fetch, "POST /api/machines/quota")).toBe(2));
    expect((await bodies(batch.fetch, "POST /api/machines/quota"))[1]).toEqual({
      account_ids: ["b3"],
    });
  });
});

describe("Quota accessibility", () => {
  it("breaks no rule", async () => {
    await open();
    await expectNoAxeViolations();
  });
});
