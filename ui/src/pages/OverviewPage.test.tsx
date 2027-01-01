import { act, screen, within } from "@testing-library/react";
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
function renderOverview(status: Overview = overview(), extra: Record<string, Reply> = {}) {
  return renderApp(paths.overview, {
    "GET /api/status": reply(status),
    "GET /api/settings": reply(settings()),
    "GET /api/runs": reply([]),
    "GET /api/customers": reply([]),
    "GET /api/tickets": reply([]),
    ...extra,
  });
}

/** A slot as the tables show it, "15:00–16:00". */
const SLOT_TEXT = /^\d\d:\d\d–\d\d:\d\d$/;

/** The part that says whether the next 06:00 run will book. */
async function readiness() {
  return within(await screen.findByRole("region", { name: "Lượt tới" }));
}

/** Machine `number`'s row in the next run's table. */
async function machineRow(number: number) {
  const table = await (await readiness()).findByRole("table", { name: "Lượt tới" });
  const link = await within(table).findByRole("link", { name: `Máy ${number}` });
  return within(link.closest("tbody") as HTMLElement);
}

beforeEach(() => {
  // "Tomorrow" is 16/10: the page reads today from the clock.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 15, 0, 30));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("OverviewPage", () => {
  it("is titled alone, without the summary tiles", async () => {
    renderOverview();

    expect(await screen.findByRole("heading", { level: 1, name: "Tổng quan" })).toBeVisible();
    await readiness();
    expect(screen.queryByText(/máy sẵn sàng/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Tự đặt: bật/)).not.toBeInTheDocument();
  });
});

describe("OverviewPage readiness", () => {
  it("says for which day the next run books, each machine marked ready", async () => {
    renderOverview();

    const card = await readiness();
    const row = await machineRow(1);
    expect(row.getByText("CN 18/10")).toBeInTheDocument();
    expect(await row.findByRole("img", { name: "Sẵn sàng" })).toBeInTheDocument();
    expect(row.getByText("15:00–16:00")).toBeInTheDocument();
    expect(row.getByText("16:00–17:00")).toBeInTheDocument();
    expect(row.getByRole("link", { name: "Máy 1" })).toHaveAttribute("href", "/schedule?machine=1");
    expect(card.getByRole("link", { name: "Sửa lịch" })).toHaveAttribute("href", "/schedule");
  });

  it("leads to the Settings when the daily booking is off, and counts it in the side bar", async () => {
    const status = overview();
    renderOverview({ ...status, schedule: { ...status.schedule, enabled: false } });

    const card = await readiness();
    expect(
      card.getByRole("link", { name: "Tự đặt đang tắt: sáng mai không đặt sân." }),
    ).toHaveAttribute("href", "/settings");
    expect(card.queryByRole("button")).not.toBeInTheDocument();
    const row = await machineRow(1);
    expect(
      await row.findByRole("img", {
        name: "Chưa sẵn sàng: Tự đặt đang tắt: sáng mai không đặt sân.",
      }),
    ).toBeInTheDocument();
    const header = within(screen.getByRole("banner"));
    expect(header.getByRole("link", { name: "Tổng quan, 1 việc chặn lượt 06:00" })).toBeVisible();
  });

  it("leads to the Settings when Windows keeps the PC from waking", async () => {
    renderOverview(overview({ wake_blocked: true }));

    const card = await readiness();
    expect(
      card.getByRole("link", {
        name: "Windows chưa cho máy tính tự thức dậy lúc 05:50: tắt rồi bật lại Tự đặt.",
      }),
    ).toHaveAttribute("href", "/settings");
  });

  it("marks a machine without an account red, why on hover only", async () => {
    const an = customer("a1", { accounts: [account("b1"), account("b2")] });
    renderOverview(overview(), { "GET /api/customers": reply([an]) });

    const row = await machineRow(1);
    const mark = await row.findByRole("img", {
      name: "Chưa sẵn sàng: Chưa chọn tài khoản: máy này sẽ không đặt.",
    });
    expect(mark).toHaveAttribute("title", "Chưa chọn tài khoản: máy này sẽ không đặt.");
    expect(row.queryByText("Chưa chọn tài khoản: máy này sẽ không đặt.")).not.toBeInTheDocument();
    expect(row.queryByRole("link", { name: "Chọn tài khoản" })).not.toBeInTheDocument();
  });

  it("leaves an account with fewer bookings left than slots to the user", async () => {
    const read = {
      utility: "Sân Tennis",
      sport: "tennis",
      month_limit: 8,
      pending: null,
      read_at: "",
    };
    const quota = [{ ...read, month: "2026-10", used: 7 }];
    const an = customer("a1", { accounts: [account("b1", { device: 0, quota })] });
    renderOverview(overview(), { "GET /api/customers": reply([an]) });

    // The slots past the quota fall back on each other: the first booked, the rest refused.
    const row = await machineRow(1);
    expect(await row.findByRole("img", { name: "Sẵn sàng" })).toBeInTheDocument();
  });

  it("marks an account whose quota could not be read again lately to look at", async () => {
    const an = customer("a1", {
      accounts: [
        account("b1", {
          device: 0,
          read_at: "2026-10-14T06:03:00.000",
          not_read_at: "2026-10-14T21:07:00.000",
        }),
      ],
    });
    renderOverview(overview(), { "GET /api/customers": reply([an]) });

    const row = await machineRow(1);
    expect(
      await row.findByRole("img", {
        name: "Cần xem: Hạn mức của tài khoản chưa đọc lại được từ 06:03 T4 14/10: số còn lại có thể đã cũ.",
      }),
    ).toBeInTheDocument();
  });

  it("lists the slots in the order the run tries them, a later one first", async () => {
    renderOverview(overview(), {
      "GET /api/settings": reply(settings({ slots: ["16:00 - 17:00", "15:00 - 16:00"] })),
    });

    const row = await machineRow(1);
    const slots = (await row.findAllByText(SLOT_TEXT)).map((slot) => slot.textContent);
    expect(slots).toEqual(["16:00–17:00", "15:00–16:00"]);
  });

  it("leaves two machines on the same court and slot to the user", async () => {
    const same = {
      mumu_index: 1,
      slots: ["16:00 - 17:00"],
      subdivision: "",
      sport: "tennis",
      court: "S6 - Sân tennis",
      venue_keyword: "Origami",
      days: [],
    };
    renderOverview(overview(), {
      "GET /api/settings": reply(settings({ instances: [same] })),
    });

    // One gets it, the other falls back: not a mistake.
    const row = await machineRow(2);
    expect(await row.findByRole("img", { name: "Sẵn sàng" })).toBeInTheDocument();
  });

  it("marks a machine whose days leave out the next day of play", async () => {
    // 18/10 is a Sunday; the machine books on Mondays only.
    renderOverview(overview(), { "GET /api/settings": reply(settings({ days: [0] })) });

    const row = await machineRow(1);
    expect(await row.findByRole("img", { name: "Không đặt CN 18/10" })).toBeInTheDocument();
  });

  it("guides a new PC to the setup before any run", async () => {
    renderOverview(overview(), {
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
    expect(
      await card.findByRole("link", { name: "Máy tính chưa có MuMu Player." }),
    ).toHaveAttribute("href", "/settings/setup?step=mumu");
  });

  it("has no accessibility violations", async () => {
    renderOverview(overview(), { "GET /api/runs": reply([runSummary(41, { device: 0 })]) });

    await machineRow(1);
    await screen.findByRole("region", { name: "Lượt trước" });
    await expectNoAxeViolations();
  });
});

describe("OverviewPage this morning", () => {
  it("shows how each machine's 06:00 run went, the machine leading to its details", async () => {
    renderOverview(overview(), { "GET /api/runs": reply([runSummary(41, { device: 0 })]) });

    const morning = within(await screen.findByRole("region", { name: "Lượt trước" }));
    expect(await morning.findAllByRole("img", { name: "Đã đặt" })).toHaveLength(2);
    expect(morning.getByRole("img", { name: "2/2 ca đã đặt" })).toBeInTheDocument();
    expect(morning.getByRole("link", { name: "Máy 1" })).toHaveAttribute("href", "/history?run=41");
    expect(morning.getByRole("link", { name: "Xem vé" })).toHaveAttribute("href", "/tickets");
    expect(morning.queryByText(/^chơi/)).not.toBeInTheDocument();
  });

  const SLOT = { finished_at: "2026-10-15T06:00:06.120", seconds: 6, commands: 54 };

  it("says why a slot was not booked on hover only", async () => {
    const run = runSummary(41, {
      device: 0,
      status: "partial",
      booked: 1,
      total: 2,
      slots: [
        { ...SLOT, slot: "16:00 - 17:00", ok: false, reason: "Slot 16:00 - 17:00 is fully booked" },
        { ...SLOT, slot: "15:00 - 16:00", ok: true, reason: null },
      ],
    });
    renderOverview(overview(), { "GET /api/runs": reply([run]) });

    const morning = within(await screen.findByRole("region", { name: "Lượt trước" }));
    const failed = await morning.findByRole("img", { name: "Không đặt được: Hết chỗ" });
    expect(failed).toHaveAttribute("title", "Hết chỗ");
    expect(morning.queryByText("Hết chỗ")).not.toBeInTheDocument();
    expect(morning.getByRole("img", { name: "Đã đặt" })).toBeInTheDocument();
    expect(morning.getByRole("img", { name: "1/2 ca đã đặt" })).toBeInTheDocument();
  });

  it("lists the slots in the order they were tried, a later one first", async () => {
    const run = runSummary(41, {
      device: 0,
      slots: [
        { ...SLOT, slot: "16:00 - 17:00", ok: true, reason: null },
        { ...SLOT, slot: "15:00 - 16:00", ok: true, reason: null },
      ],
    });
    renderOverview(overview(), { "GET /api/runs": reply([run]) });

    const morning = within(await screen.findByRole("region", { name: "Lượt trước" }));
    const slots = (await morning.findAllByText(SLOT_TEXT)).map((slot) => slot.textContent);
    expect(slots).toEqual(["16:00–17:00", "15:00–16:00"]);
  });

  it("leaves the tickets to the Tickets page", async () => {
    const run = runSummary(41, { device: 0, play_date: "2026-10-17" });
    renderOverview(overview(), {
      "GET /api/runs": reply([run]),
      "GET /api/tickets": reply([ticket("T2", { play_date: "2026-10-17" })]),
    });

    const morning = within(await screen.findByRole("region", { name: "Lượt trước" }));
    expect(await morning.findByText("T7 17/10")).toBeInTheDocument();
    expect(morning.queryByText("Chưa gửi")).not.toBeInTheDocument();
    expect(morning.queryByRole("link", { name: "Gửi vé" })).not.toBeInTheDocument();
  });

  it("marks a run that failed before it tried a slot", async () => {
    const run = runSummary(41, {
      device: 0,
      status: "failed",
      booked: 0,
      slots: [],
      error: "Run ended: the device froze",
    });
    renderOverview(overview(), { "GET /api/runs": reply([run]) });

    const morning = within(await screen.findByRole("region", { name: "Lượt trước" }));
    expect(await morning.findByRole("img", { name: /^Không đặt được/ })).toBeInTheDocument();
    expect(morning.getByRole("img", { name: "0/2 ca đã đặt" })).toBeInTheDocument();
  });

  it("keeps its title when the last run was an earlier morning", async () => {
    const before = runSummary(40, { started_at: "2026-10-13T05:50:00.000" });
    renderOverview(overview(), { "GET /api/runs": reply([before]) });

    expect(await screen.findByRole("region", { name: "Lượt trước" })).toBeInTheDocument();
  });

  it("shows no part for it before the first run", async () => {
    renderOverview();

    await readiness();
    expect(screen.getAllByRole("region")).toHaveLength(1);
  });
});

describe("OverviewPage while a run goes on", () => {
  it.each([
    ["scheduled", "Đang đặt sân theo hẹn giờ 06:00"],
    ["dry_run", "Đang chạy thử"],
    ["manual", "Đang đặt sân (chạy thủ công)"],
    ["setup", "Đang thiết lập tự động"],
  ])("names a %s run in the side bar", async (trigger, words) => {
    renderOverview(overview({ running: { trigger, pid: 4242, since: "05:50:02", runs: [] } }));

    const header = screen.getByRole("banner");
    expect(await within(header).findByRole("status")).toHaveTextContent(words);
  });

  it("shows no run while nothing runs", async () => {
    renderOverview();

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
    return renderOverview(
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
    renderOverview(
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
    renderOverview(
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
    renderOverview(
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
    renderOverview(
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
