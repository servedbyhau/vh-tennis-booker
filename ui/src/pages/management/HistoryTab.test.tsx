import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { paths } from "../../paths";
import { renderApp } from "../../test/app";
import { expectNoAxeViolations } from "../../test/axe";
import { reply, requestsTo } from "../../test/backend";
import { step } from "../../test/liveSocket";
import { runSummary } from "../../test/runs";
import { settings } from "../../test/settings";

/** This morning's 06:00 run: the first slot booked, the second full. */
const PARTIAL = runSummary(26, {
  status: "partial",
  booked: 1,
  slots: [
    {
      slot: "15:00 - 16:00",
      ok: true,
      reason: null,
      finished_at: "2026-10-15T06:00:06.120",
      seconds: 6,
      commands: 54,
    },
    {
      slot: "16:00 - 17:00",
      ok: false,
      reason: "Slot 16:00 - 17:00 is fully booked",
      finished_at: "2026-10-15T06:00:11.300",
      seconds: 4.3,
      commands: 30,
    },
  ],
});

/** Last night's dry run: it went through its one slot. */
const DRY = runSummary(25, {
  trigger: "dry_run",
  dry_run: true,
  started_at: "2026-10-14T19:43:00.000",
  finished_at: "2026-10-14T19:44:10.000",
  booked: 1,
  total: 1,
  slots: [
    {
      slot: "18:00 - 19:00",
      ok: true,
      reason: null,
      finished_at: "2026-10-14T19:44:10.000",
      seconds: 7,
      commands: 50,
    },
  ],
});

/** A booking started by hand that stopped before any slot. */
const STOPPED = runSummary(24, {
  trigger: "manual",
  started_at: "2026-10-12T08:32:16.966",
  play_date: null,
  court: null,
  status: "failed",
  booked: 0,
  total: 0,
  slots: [],
  error: "Another run is in progress: dry_run run (pid 17156) since 08:32:10",
});

const RUNS = [PARTIAL, DRY, STOPPED];

/** Run 26 in full: its slots, its steps and two lines of its log. */
const RUN_26 = {
  ...PARTIAL,
  steps: [
    step(1, {
      run_id: 26,
      time: "2026-10-15T05:50:02.200",
      kind: "run_started",
      data: { trigger: "scheduled" },
    }),
    step(2, {
      run_id: 26,
      time: "2026-10-15T06:00:00.004",
      kind: "booking_started",
      data: { date: "2026-10-17", court: "S6 - Sân tennis" },
    }),
    step(3, {
      run_id: 26,
      time: "2026-10-15T06:00:06.120",
      kind: "slot_booked",
      category: "slot",
      data: { slot: "15:00 - 16:00", seconds: 6, dry_run: false },
    }),
    step(4, {
      run_id: 26,
      time: "2026-10-15T06:00:11.300",
      kind: "slot_failed",
      category: "error",
      data: { slot: "16:00 - 17:00", reason: "Slot 16:00 - 17:00 is fully booked", seconds: 4.3 },
    }),
  ],
  log_lines: [
    { id: 1, time: "2026-10-15T05:50:02.073", level: "INFO", message: "court-booker 0.6.0" },
    { id: 2, time: "2026-10-15T06:00:06.120", level: "INFO", message: "Booking confirmed" },
  ],
};

const REPLIES = { "GET /api/runs": reply(RUNS), "GET /api/runs/26": reply(RUN_26) };

/** The list of the runs. */
function panel() {
  return screen.findByRole("region", { name: "Lịch sử" });
}

/** The rows of the list, as their text. */
async function rows() {
  const list = await within(await panel()).findByRole("list");
  return within(list)
    .getAllByRole("link")
    .map((link) => link.textContent);
}

beforeEach(() => {
  // Today is 15/10: the rows name this morning and last night.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 15, 9, 30));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("History list", () => {
  it("lists the real bookings: what they booked, each slot and why it failed", async () => {
    const { fetch } = renderApp(paths.history, REPLIES);

    expect(await rows()).toEqual([
      // The hidden words after the mark and a failed slot are for screen readers.
      "T7 17/10 · Tennis S61/2Đặt được 1/2✓ 15:00✕ 16:00 Hết chỗtheo hẹn giờ T5 15/10",
      "T2 12/10✕Không đặt được✕ Đang có lượt chạy khácchạy tay T2 12/10 08:32",
    ]);
    const query = new URL(fetch.mock.calls.find(([r]) => r.url.includes("/api/runs"))![0].url);
    // The runs that started this month.
    expect(Object.fromEntries(query.searchParams)).toEqual({ started: "2026-10", limit: "500" });
  });

  it("adds the dry runs on request, without asking the backend again", async () => {
    const { fetch } = renderApp(paths.history, REPLIES);
    await rows();

    fireEvent.click(screen.getByRole("checkbox", { name: "Gồm cả chạy thử" }));

    const shown = await rows();
    expect(shown).toHaveLength(3);
    expect(shown[1]).toBe("T7 17/10 · Tennis S6ThửChạy thử đạt○ 18:00chạy thử T4 14/10 19:43");
    expect(requestsTo(fetch, "GET /api/runs")).toBe(1);
  });

  it("goes to another month, its newest run beside it", async () => {
    const { fetch, router } = renderApp(`${paths.history}?run=26`, REPLIES);
    await rows();
    const month = within(within(await panel()).getByRole("group", { name: "Tháng" }));
    expect(month.getByText("Tháng 10/2026")).toBeVisible();

    fireEvent.click(month.getByRole("button", { name: "Tháng trước" }));

    expect(await month.findByText("Tháng 09/2026")).toBeVisible();
    const runs = fetch.mock.calls.filter(([request]) => request.url.includes("/api/runs?"));
    expect(new URL(runs.at(-1)![0].url).searchParams.get("started")).toBe("2026-09");
    expect(router.state.location.search).toBe("");
  });

  it("says when there is no run yet", async () => {
    renderApp(paths.history, { "GET /api/runs": reply([]) });

    expect(
      await within(await panel()).findByText("Tháng này không có lượt chạy nào."),
    ).toBeInTheDocument();
  });

  it("names the machine of a run that booked beside the first one", async () => {
    const other = runSummary(27, { device: 1, court: "S9 - Sân tennis", booked: 2 });
    renderApp(paths.history, {
      "GET /api/runs": reply([other, { ...PARTIAL, device: 0 }]),
      "GET /api/settings": reply(settings({ mumu_index: 0 })),
    });

    const [first, second] = await rows();
    expect(first).toMatch(/theo hẹn giờ T5 15\/10 · Máy 2$/);
    expect(second).toMatch(/theo hẹn giờ T5 15\/10$/); // the first instance
  });

  it("names whose account a run booked with, the account on hover and in the run", async () => {
    const holder = { device: 1, customer: "Anh An", account: "Căn A" };
    const theirs = runSummary(27, holder);
    renderApp(`${paths.history}?run=27`, {
      "GET /api/runs": reply([theirs]),
      "GET /api/runs/27": reply({ ...theirs, steps: [], log_lines: [] }),
    });

    const [first] = await rows();
    expect(first).toMatch(/theo hẹn giờ T5 15\/10 · Anh An$/);
    expect(screen.getByTitle("Anh An · Căn A")).toBeVisible();
    expect(await screen.findByText(/theo hẹn giờ · Anh An · Căn A$/)).toBeVisible();
  });

  it("says when there are dry runs only", async () => {
    renderApp(paths.history, { "GET /api/runs": reply([DRY]) });

    const history = await panel();
    expect(
      await within(history).findByText("Tháng này không có lần đặt thật nào."),
    ).toBeInTheDocument();
  });

  it("reads in English", async () => {
    await i18n.changeLanguage("en");
    renderApp(paths.history, REPLIES);

    const history = await screen.findByRole("region", { name: "History" });
    const list = await within(history).findByRole("list");
    expect(within(list).getAllByRole("link")[0]).toHaveTextContent(
      "Sat 17 Oct · Tennis S61/2Booked 1/2✓ 15:00✕ 16:00 Fully bookedon schedule Thu 15 Oct",
    );
  });
});

describe("History run", () => {
  it("opens the newest run listed when none is asked for", async () => {
    const { router } = renderApp(paths.history, REPLIES);

    expect(
      await screen.findByRole("article", { name: "Chơi Thứ Bảy 17/10 · Tennis S6" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { current: true })).toHaveAttribute("href", "/history?run=26");
    expect(router.state.location.search).toBe("");
  });

  it("opens a run beside the list, which keeps its choice", async () => {
    const { router } = renderApp(paths.history, REPLIES);
    await rows();
    fireEvent.click(screen.getByRole("checkbox", { name: "Gồm cả chạy thử" }));

    fireEvent.click(screen.getByRole("link", { name: /^T7 17\/10 · Tennis S6\s*Đặt được 1\/2/ }));

    const run = await screen.findByRole("article", { name: "Chơi Thứ Bảy 17/10 · Tennis S6" });
    expect(router.state.location.search).toBe("?run=26");
    expect(within(run).getByText("Đặt được 1/2")).toBeInTheDocument();
    expect(within(run).getByText("đặt sáng nay T5 15/10 · theo hẹn giờ")).toBeInTheDocument();
    const [booked, failed] = within(run).getAllByRole("list")[0]!.querySelectorAll("li");
    expect(booked).toHaveTextContent("15:00–16:00Đã đặtXong lúc 06:00:06 · mất 6,0 giây");
    expect(failed).toHaveTextContent("16:00–17:00Không đặt đượcHết chỗ");

    expect(await rows()).toHaveLength(3);
    expect(
      screen.getByRole("link", { name: /^T7 17\/10 · Tennis S6\s*Đặt được 1\/2/ }),
    ).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("checkbox", { name: "Gồm cả chạy thử" })).toBeChecked();
  });

  it("shows every step of the run and the engine's reason", async () => {
    renderApp(`${paths.history}?run=26`, REPLIES);

    const run = await screen.findByRole("article", { name: "Chơi Thứ Bảy 17/10 · Tennis S6" });
    const steps = within(run).getAllByRole("list")[1]!.querySelectorAll("li");
    expect([...steps].map((item) => item.textContent)).toEqual([
      "05:50:02Bắt đầu theo hẹn giờ",
      "06:00:00Bắt đầu đặt cho Thứ Bảy 17/10 · sân Tennis S6",
      "06:00:06✓ Đặt được 15:00–16:00 (6,0 giây)",
      "06:00:11✕ Không đặt được 16:00–17:00 (4,3 giây)Slot 16:00 - 17:00 is fully booked",
    ]);
    expect(within(run).getByText("Bắt đầu đặt cho Thứ Bảy 17/10 · sân Tennis S6").tagName).toBe(
      "MARK",
    );
  });

  it("keeps the technical log closed until asked for", async () => {
    renderApp(`${paths.history}?run=26`, REPLIES);

    const summary = await screen.findByText("Chi tiết kỹ thuật");
    const details = summary.closest("details");
    expect(details).not.toHaveAttribute("open");
    // The log keeps its columns, so the text is compared as it is.
    expect(details?.textContent).toContain("05:50:02.073 INFO    court-booker 0.6.0");
  });

  it("says a dry run booked nothing", async () => {
    renderApp(`${paths.history}?run=25`, {
      "GET /api/runs/25": reply({ ...DRY, steps: [], log_lines: [] }),
    });

    const run = await screen.findByRole("article", { name: "Chơi Thứ Bảy 17/10 · Tennis S6" });
    expect(within(run).getByText("Chạy thử đạt")).toBeInTheDocument();
    expect(within(run).getByText("chạy thử tối hôm qua T4 14/10")).toBeInTheDocument();
    expect(within(run).getAllByRole("listitem")[0]).toHaveTextContent(
      '18:00–19:00Tới xác nhậnDừng trước nút "Xác nhận", không đặt thật',
    );
  });

  it("says why a run stopped before any slot", async () => {
    renderApp(`${paths.history}?run=24`, {
      "GET /api/runs/24": reply({ ...STOPPED, steps: [], log_lines: [] }),
    });

    const run = await screen.findByRole("article", { name: "Lượt chạy Thứ Hai 12/10" });
    expect(within(run).getByText("Đang có lượt chạy khác")).toBeInTheDocument();
  });

  it("adds the steps of a running run as the live feed brings them", async () => {
    const { live } = renderApp(`${paths.history}?run=26`, REPLIES);
    await screen.findByText("Bắt đầu theo hẹn giờ");

    act(() => {
      live.current().open();
      live.current().send(
        step(5, {
          run_id: 26,
          time: "2026-10-15T06:00:12.000",
          kind: "run_finished",
          data: { status: "partial", booked: 1, total: 2 },
        }),
      );
    });

    expect(await screen.findByText("Xong: 1/2 khung thành công")).toBeInTheDocument();
  });

  it("says when the run asked for does not exist", async () => {
    renderApp(`${paths.history}?run=99`, REPLIES);

    await panel();
    const history = screen.getByRole("main");
    expect(await within(history).findByRole("alert")).toHaveTextContent(
      "Không tìm thấy dữ liệu này.",
    );
  });
});

describe("Statistics", () => {
  it("sums the 06:00 runs of the month", async () => {
    const { fetch } = renderApp(paths.stats, {
      "GET /api/runs": reply([PARTIAL]),
      "GET /api/settings": reply(settings()),
    });

    expect(
      await screen.findByText("Các lượt 06:00 của tháng 10/2026 (1 lượt chạy của các máy)."),
    ).toBeVisible();
    expect(screen.getByText("1/2")).toBeVisible();
    const query = new URL(fetch.mock.calls.find(([r]) => r.url.includes("/api/runs"))![0].url);
    expect(Object.fromEntries(query.searchParams)).toEqual({
      trigger: "scheduled",
      dry_run: "false",
      started: "2026-10",
      limit: "500",
    });
  });
});

describe("History accessibility", () => {
  it("breaks no rule, a run open beside the list", async () => {
    renderApp(paths.history, REPLIES);
    await rows();
    await expectNoAxeViolations();
  });

  it("breaks no rule on the statistics", async () => {
    renderApp(paths.stats, REPLIES);
    await screen.findByRole("heading", { level: 1, name: "Lịch sử" });
    await expectNoAxeViolations();
  });
});
