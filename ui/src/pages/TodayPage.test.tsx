import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Overview } from "../api/types";
import { paths } from "../paths";
import { renderApp } from "../test/app";
import { expectNoAxeViolations } from "../test/axe";
import { type Reply, reply, requestsTo } from "../test/backend";
import { account, customer } from "../test/customers";
import { step } from "../test/liveSocket";
import { overview } from "../test/overview";
import { runSummary } from "../test/runs";
import { settings } from "../test/settings";
import { ticket } from "../test/tickets";

// Only stand-in backends here: a real PUT /api/schedule rewrites the Windows task.
function renderToday(status: Overview = overview(), extra: Record<string, Reply> = {}) {
  return renderApp(paths.today, {
    "GET /api/status": reply(status),
    "GET /api/settings": reply(settings()),
    "GET /api/runs": reply([]),
    "GET /api/customers": reply([]),
    "GET /api/tickets": reply([]),
    ...extra,
  });
}

/** The card that says whether the next 06:00 run will book. */
async function readiness() {
  return within(await screen.findByRole("region", { name: "Lượt 06:00 kế tiếp" }));
}

/** Machine `number`'s row in the readiness card. */
async function machineRow(number: number) {
  const list = await (await readiness()).findByRole("list", { name: "Các máy" });
  const link = await within(list).findByRole("link", { name: `Máy ${number}` });
  return within(link.closest("li") as HTMLElement);
}

beforeEach(() => {
  // "Tomorrow" is 16/10: the page reads today from the clock.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 15, 0, 30));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("TodayPage readiness", () => {
  it("says when the next run starts, for which day, and that it is ready", async () => {
    renderToday();

    const card = await readiness();
    expect(
      card.getByText("06:00 sáng mai, còn 29 giờ 30 phút · đặt sân ngày Chủ Nhật 18/10"),
    ).toBeInTheDocument();
    const row = await machineRow(1);
    expect(row.getByText("Sẵn sàng")).toBeInTheDocument();
    expect(row.getByText("15:00–16:00, 16:00–17:00")).toBeInTheDocument();
    expect(card.getByRole("link", { name: "Sửa lịch đặt" })).toHaveAttribute("href", "/schedule");
  });

  it("offers to switch the daily booking on when it is off, and counts it in the header", async () => {
    const status = overview();
    const { fetch } = renderToday(
      { ...status, schedule: { ...status.schedule, enabled: false } },
      { "PUT /api/schedule": reply({ ...status.schedule, enabled: true }) },
    );

    const card = await readiness();
    expect(card.getByText("Tự đặt đang tắt: sáng mai không đặt sân.")).toBeInTheDocument();
    expect(card.getByText("Chưa sẵn sàng")).toBeInTheDocument();
    const header = within(screen.getByRole("banner"));
    expect(header.getByRole("link", { name: "Hôm nay, 1 việc chặn lượt 06:00" })).toBeVisible();

    fireEvent.click(card.getByRole("button", { name: "Bật Tự đặt" }));

    await waitFor(() => expect(requestsTo(fetch, "PUT /api/schedule")).toBe(1));
  });

  it("leads to the Settings when Windows keeps the PC from waking", async () => {
    renderToday(overview({ wake_blocked: true }));

    const card = await readiness();
    expect(
      card.getByText("Windows chưa cho máy tính tự thức dậy lúc 05:50: tắt rồi bật lại Tự đặt."),
    ).toBeInTheDocument();
    expect(card.getByRole("link", { name: "Mở Cài đặt" })).toHaveAttribute("href", "/settings");
  });

  it("puts the fix of a machine without an account in its row", async () => {
    const an = customer("a1", { accounts: [account("b1"), account("b2")] });
    renderToday(overview(), { "GET /api/customers": reply([an]) });

    const row = await machineRow(1);
    expect(await row.findByText("Chưa chọn tài khoản: máy này sẽ không đặt.")).toBeInTheDocument();
    expect(row.getByText("Chưa sẵn sàng")).toBeInTheDocument();
    expect(row.getByRole("link", { name: "Chọn tài khoản" })).toHaveAttribute(
      "href",
      "/schedule?machine=1",
    );
  });

  it("warns of an account with too few bookings left, with its quota a press away", async () => {
    const read = {
      utility: "Sân Tennis",
      sport: "tennis",
      month_limit: 8,
      pending: null,
      read_at: "",
    };
    const quota = [{ ...read, month: "2026-10", used: 7 }];
    const an = customer("a1", { accounts: [account("b1", { device: 0, quota })] });
    renderToday(overview(), { "GET /api/customers": reply([an]) });

    const row = await machineRow(1);
    expect(
      await row.findByText("Tài khoản chỉ còn 1 vé, ít hơn 2 khung giờ đặt."),
    ).toBeInTheDocument();
    expect(row.getByText("Cần xem")).toBeInTheDocument();
    expect(row.getByRole("link", { name: "Xem hạn mức" })).toHaveAttribute(
      "href",
      "/quota?customer=a1",
    );
  });

  it("warns of an account whose quota could not be read again lately", async () => {
    const an = customer("a1", {
      accounts: [
        account("b1", {
          device: 0,
          read_at: "2026-10-14T06:03:00.000",
          not_read_at: "2026-10-14T21:07:00.000",
        }),
      ],
    });
    renderToday(overview(), { "GET /api/customers": reply([an]) });

    const row = await machineRow(1);
    expect(
      await row.findByText(
        "Hạn mức của tài khoản chưa đọc lại được từ 06:03 T4 14/10: số còn lại có thể đã cũ.",
      ),
    ).toBeInTheDocument();
    expect(row.getByText("Cần xem")).toBeInTheDocument();
    expect(row.getByRole("link", { name: "Xem hạn mức" })).toHaveAttribute(
      "href",
      "/quota?customer=a1",
    );
  });

  it("warns of two machines that would book the same court and slot", async () => {
    const same = {
      mumu_index: 1,
      slots: ["16:00 - 17:00"],
      subdivision: "",
      sport: "tennis",
      court: "S6 - Sân tennis",
      venue_keyword: "Origami",
      days: [],
    };
    renderToday(overview(), { "GET /api/settings": reply(settings({ instances: [same] })) });

    const row = await machineRow(2);
    expect(
      await row.findByText("Máy 1, 2 cùng đặt Tennis S6 lúc 16:00: chỉ một máy lấy được."),
    ).toBeInTheDocument();
    expect(row.getByRole("link", { name: "Đổi khung giờ" })).toHaveAttribute(
      "href",
      "/schedule?machine=2",
    );
  });

  it("guides a new PC to the setup before any run", async () => {
    renderToday(overview(), {
      "GET /api/setup": reply({ mumu: "user", wake_timers: "ok", machines: [] }),
      "GET /api/keep-on": reply({ on: false, modern_standby: false }),
      "GET /api/time-sync": reply({ on: false, times: [] }),
      "GET /api/zalo": reply({ linked: false, name: null, enabled: true }),
      "GET /api/discord": reply({ linked: false, name: null, enabled: true }),
    });

    expect(await screen.findByText("Bắt đầu: còn 5 bước thiết lập")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tiếp tục thiết lập" })).toHaveAttribute(
      "href",
      "/settings/setup",
    );
    const card = await readiness();
    expect(await card.findByText("Máy tính chưa có MuMu Player.")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    renderToday();

    await machineRow(1);
    await expectNoAxeViolations();
  });
});

describe("TodayPage results and tickets", () => {
  it("shows how this morning's 06:00 run went, a link to its details", async () => {
    renderToday(overview(), { "GET /api/runs": reply([runSummary(41, { device: 0 })]) });

    const results = within(await screen.findByRole("region", { name: "Kết quả sáng nay" }));
    expect(await results.findByText("Đã đặt 2/2")).toBeInTheDocument();
    expect(results.getByRole("link", { name: "Xem chi tiết" })).toHaveAttribute(
      "href",
      "/history?run=41",
    );
  });

  it("names the day of the last run when none ran this morning", async () => {
    const before = runSummary(40, { started_at: "2026-10-13T05:50:00.000" });
    renderToday(overview(), { "GET /api/runs": reply([before]) });

    expect(
      await screen.findByRole("region", { name: "Lượt 06:00 gần nhất, T3 13/10" }),
    ).toBeInTheDocument();
  });

  it("lists the tickets of today and tomorrow not sent to their customer, soonest first", async () => {
    renderToday(overview(), {
      "GET /api/tickets": reply([
        ticket("T1", { customer: "Anh An" }),
        ticket("T2", { sent_at: "2026-10-15T00:10" }),
        ticket("T3", { customer: null, account: null }),
        ticket("T4", { customer: "Chị Bình", play_date: "2026-10-15", slot: "19:00 - 20:00" }),
        ticket("T5", { customer: "Anh Cường", play_date: "2026-10-17" }),
      ]),
    });

    const unsent = within(await screen.findByRole("region", { name: "Vé chưa gửi khách" }));
    await unsent.findByText("Anh An");
    expect(unsent.getAllByRole("listitem").map((item) => item.firstChild?.textContent)).toEqual([
      "Chị Bình",
      "Anh An",
      "Chưa gán khách",
    ]);
    expect(unsent.getByRole("link", { name: "Mở vé" })).toHaveAttribute("href", "/tickets");
  });
});

describe("TodayPage while a run goes on", () => {
  it.each([
    ["scheduled", "Đang đặt sân theo hẹn giờ 06:00"],
    ["dry_run", "Đang chạy thử"],
    ["manual", "Đang đặt sân (chạy thủ công)"],
    ["setup", "Đang thiết lập tự động"],
  ])("names a %s run in the header", async (trigger, words) => {
    renderToday(overview({ running: { trigger, pid: 4242, since: "05:50:02", runs: [] } }));

    const header = screen.getByRole("banner");
    expect(await within(header).findByRole("status")).toHaveTextContent(words);
  });

  it("shows no run while nothing runs", async () => {
    renderToday();

    await readiness();
    expect(within(screen.getByRole("banner")).queryByRole("status")).not.toBeInTheDocument();
  });

  const SLOTS = ["15:00 - 16:00", "16:00 - 17:00"];
  /** The 06:00 run so far: started, waited, booking the first slot. */
  const STEPS = [
    step(101, {
      run_id: 30,
      time: "2026-10-15T05:50:02.200",
      kind: "run_started",
      data: { trigger: "scheduled", slots: SLOTS, dry_run: false },
    }),
    step(102, {
      run_id: 30,
      time: "2026-10-15T06:00:00.004",
      kind: "booking_started",
      data: { date: "2026-10-17", court: "S6 - Sân tennis" },
    }),
    step(103, {
      run_id: 30,
      time: "2026-10-15T06:00:00.010",
      kind: "slot_started",
      data: { slot: SLOTS[0], round: 1, rounds: 2 },
    }),
  ];
  const RUNNING = runSummary(30, {
    status: "running",
    finished_at: null,
    booked: 0,
    total: 0,
    slots: [],
  });

  function renderLive() {
    return renderToday(
      overview({
        running: { trigger: "scheduled", pid: 4242, since: "2026-10-15T05:50:01.900", runs: [30] },
        last_run: RUNNING,
      }),
      { "GET /api/runs/30": reply({ ...RUNNING, steps: STEPS, log_lines: [] }) },
    );
  }

  it("shows the run as it goes above the rest", async () => {
    renderLive();

    const section = within(await screen.findByRole("region", { name: "Lượt đang chạy" }));
    const live = within(
      await section.findByRole("region", { name: "Đang đặt cho Thứ Bảy 17/10 · sân Tennis S6" }),
    );
    expect(live.getByText("15:00–16:00")).toBeInTheDocument();
    expect(live.getByText("Khung 1/2")).toBeInTheDocument();
    const newest = live.getByRole("listitem", { current: "step" });
    expect(newest).toHaveTextContent("Khung 1/2: 15:00–16:00đang chạy");
    expect(live.getByText("16:00–17:00 · đang chờ")).toBeInTheDocument();
    expect(live.getByText("0/2").parentElement).toHaveTextContent("0/2 khung đã đặt xong");
  });

  it("follows the live feed and asks the backend only when a slot ends", async () => {
    const { live, fetch } = renderLive();
    await screen.findByText("0/2");
    const status = requestsTo(fetch, "GET /api/status");

    act(() => {
      live.current().open();
      live.current().send(step(104, { run_id: 30, kind: "calendar_opened", data: { attempt: 1 } }));
    });
    expect(await screen.findByText("Đã mở lịch đặt sân")).toBeInTheDocument();
    expect(requestsTo(fetch, "GET /api/status")).toBe(status);

    act(() => {
      live.current().send(
        step(105, {
          run_id: 30,
          kind: "slot_booked",
          category: "slot",
          data: { slot: SLOTS[0], seconds: 6, dry_run: false },
        }),
      );
    });
    expect(await screen.findByText("1/2")).toBeInTheDocument();
    expect(requestsTo(fetch, "GET /api/runs/30")).toBe(1);
    expect(requestsTo(fetch, "GET /api/status")).toBe(status + 1);
  });

  it("shows the run that just ended until it lets go of the lock", async () => {
    const ended = { ...RUNNING, status: "ok", booked: 2, total: 2 };
    const finished = step(110, {
      run_id: 30,
      time: "2026-10-15T06:00:12.000",
      kind: "run_finished",
      data: { status: "ok", booked: 2, total: 2 },
    });
    renderToday(
      overview({
        running: { trigger: "scheduled", pid: 4242, since: "2026-10-15T05:50:01.900", runs: [30] },
        last_run: ended,
      }),
      { "GET /api/runs/30": reply({ ...ended, steps: [...STEPS, finished], log_lines: [] }) },
    );

    const live = await screen.findByRole("region", {
      name: "Đang đặt cho Thứ Bảy 17/10 · sân Tennis S6",
    });
    expect(await within(live).findByText("Xong: 2/2 khung thành công")).toBeInTheDocument();
    expect(within(live).queryByRole("listitem", { current: "step" })).not.toBeInTheDocument();
  });

  it("gets ready until the run holding the lock has started", async () => {
    const before = runSummary(29, { started_at: "2026-10-14T06:00:00.000" });
    renderToday(
      overview({
        running: { trigger: "dry_run", pid: 4242, since: "2026-10-15T10:00:00.000", runs: [] },
        last_run: before,
      }),
    );

    expect(await screen.findByRole("region", { name: "Đang chuẩn bị" })).toBeInTheDocument();
  });

  it("shows each MuMu instance's run when several book side by side", async () => {
    const other = { ...RUNNING, id: 31, device: 1 };
    const otherSteps = STEPS.map((item) => ({ ...item, id: item.id + 100, run_id: 31 }));
    renderToday(
      overview({
        running: {
          trigger: "scheduled",
          pid: 4242,
          since: "2026-10-15T05:50:01.900",
          runs: [30, 31],
        },
        last_run: other,
      }),
      {
        "GET /api/runs/30": reply({ ...RUNNING, device: 0, steps: STEPS, log_lines: [] }),
        "GET /api/runs/31": reply({ ...other, steps: otherSteps, log_lines: [] }),
      },
    );

    const first = await screen.findByRole("region", {
      name: "MuMu 0 · Đang đặt cho Thứ Bảy 17/10 · sân Tennis S6",
    });
    const second = await screen.findByRole("region", {
      name: "MuMu 1 · Đang đặt cho Thứ Bảy 17/10 · sân Tennis S6",
    });
    expect(within(first).getByText("Khung 1/2")).toBeInTheDocument();
    expect(within(second).getByText("Khung 1/2")).toBeInTheDocument();
  });

  it("names a dry run as such", async () => {
    const dry = STEPS.map((item, index) =>
      index === 0 ? { ...item, data: { trigger: "dry_run", slots: SLOTS, dry_run: true } } : item,
    );
    renderToday(
      overview({
        running: { trigger: "dry_run", pid: 4242, since: "2026-10-15T05:50:01.900", runs: [30] },
        last_run: { ...RUNNING, dry_run: true, trigger: "dry_run" },
      }),
      { "GET /api/runs/30": reply({ ...RUNNING, steps: dry, log_lines: [] }) },
    );

    const live = await screen.findByRole("region", {
      name: "Đang chạy thử cho Thứ Bảy 17/10 · sân Tennis S6",
    });
    expect(within(live).getByText("0/2").parentElement).toHaveTextContent("0/2 khung đã qua");
  });
});
