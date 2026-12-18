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

/** The part that says whether the next 06:00 run will book. */
async function readiness() {
  return within(await screen.findByRole("region", { name: "06:00 sáng mai" }));
}

/** Machine `number`'s rows in the next run's table: its own, then one per problem. */
async function machineRow(number: number) {
  const table = await (await readiness()).findByRole("table", { name: "Các máy" });
  const link = await within(table).findByRole("link", { name: `Máy ${number}` });
  return within(link.closest("tbody") as HTMLElement);
}

/** The figure at a glance of the next run, by its label. */
async function nextTile(label = "06:00 sáng mai · chơi CN 18/10") {
  return within(await screen.findByRole("group", { name: label }));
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
    const tile = await nextTile();
    expect(tile.getByTitle("Còn lại")).toHaveTextContent("29 giờ 30 phút");
    expect(tile.getByText("Tự đặt: bật")).toBeInTheDocument();
    const row = await machineRow(1);
    expect(await tile.findByText("1/1 máy sẵn sàng")).toBeInTheDocument();
    expect(row.getByText("Sẵn sàng")).toBeInTheDocument();
    expect(row.getByText("15:00–16:00")).toBeInTheDocument();
    expect(row.getByText("16:00–17:00")).toBeInTheDocument();
    expect(card.getByRole("link", { name: "Sửa lịch đặt" })).toHaveAttribute("href", "/schedule");
  });

  it("offers to switch the daily booking on when it is off, and counts it in the side bar", async () => {
    const status = overview();
    const { fetch } = renderToday(
      { ...status, schedule: { ...status.schedule, enabled: false } },
      { "PUT /api/schedule": reply({ ...status.schedule, enabled: true }) },
    );

    const card = await readiness();
    expect(card.getByText("Tự đặt đang tắt: sáng mai không đặt sân.")).toBeInTheDocument();
    expect(await (await nextTile()).findByText("0/1 máy sẵn sàng")).toBeInTheDocument();
    expect((await nextTile()).queryByTitle("Còn lại")).not.toBeInTheDocument();
    expect((await nextTile()).getByText("Tự đặt: tắt")).toBeInTheDocument();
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
    expect(await row.findByText("Chưa có tài khoản")).toBeInTheDocument();
    expect(row.getByTitle("Chưa chọn tài khoản: máy này sẽ không đặt.")).toBeInTheDocument();
    expect(row.getByText("Chưa sẵn sàng")).toBeInTheDocument();
    expect(row.getByRole("link", { name: "Chọn tài khoản" })).toHaveAttribute(
      "href",
      "/schedule?machine=1",
    );
  });

  it("says why a quota read took the machine's account off", async () => {
    const an = customer("a1", { accounts: [account("b1"), account("b2")] });
    const released = {
      device: 0,
      account_id: "b1",
      customer: "Nhóm An",
      account: "Căn A",
      utility: "Sân Tennis",
      month: "2026-10",
      lock: "used_up",
      released_at: "2026-10-15T06:03:00",
    };
    renderToday(overview({ released: [released] }), { "GET /api/customers": reply([an]) });

    const row = await machineRow(1);
    expect(await row.findByText("Hết hẳn lượt tháng 10/2026")).toBeInTheDocument();
    expect(
      row.getByTitle(
        "Nhóm An · Căn A đã hết hẳn lượt tháng 10/2026: đã gỡ khỏi máy lúc 06:03 T5 15/10.",
      ),
    ).toBeInTheDocument();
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
    expect(await row.findByText("Còn 1 vé, cần 2")).toBeInTheDocument();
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
    expect(await row.findByText("Hạn mức chưa đọc lại")).toBeInTheDocument();
    expect(
      row.getByTitle(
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
    expect(await row.findByText("Trùng 16:00 với máy 1, 2")).toBeInTheDocument();
    expect(row.getByRole("link", { name: "Đổi khung giờ" })).toHaveAttribute(
      "href",
      "/schedule?machine=2",
    );
  });

  it("marks a machine whose days leave out the next day of play", async () => {
    // 18/10 is a Sunday; the machine books on Mondays only.
    renderToday(overview(), { "GET /api/settings": reply(settings({ days: [0] })) });

    const row = await machineRow(1);
    expect(await row.findByText("Không đặt CN 18/10")).toBeInTheDocument();
    expect(await (await nextTile()).findByText("Không máy nào đặt ngày này.")).toBeInTheDocument();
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

describe("TodayPage this morning", () => {
  it("shows how each machine's 06:00 run went, the machine leading to its details", async () => {
    renderToday(overview(), { "GET /api/runs": reply([runSummary(41, { device: 0 })]) });

    const morning = within(await screen.findByRole("region", { name: "Sáng nay" }));
    expect(await screen.findByText("2/2 ca đã đặt")).toBeInTheDocument();
    expect(morning.getAllByRole("img", { name: "Đã đặt" })).toHaveLength(2);
    expect(morning.getByRole("link", { name: "Máy 1" })).toHaveAttribute("href", "/history?run=41");
  });

  const SLOT = { finished_at: "2026-10-15T06:00:06.120", seconds: 6, commands: 54 };

  it("says why a slot was not booked, in a few words", async () => {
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
    renderToday(overview(), { "GET /api/runs": reply([run]) });

    const morning = within(await screen.findByRole("region", { name: "Sáng nay" }));
    expect(await screen.findByText("1/2 ca đã đặt")).toBeInTheDocument();
    const lines = morning.getAllByRole("listitem");
    expect(lines.map((line) => line.textContent)).toEqual(["15:00–16:00", "16:00–17:00Hết chỗ"]);
    expect(morning.getByRole("img", { name: "Không đặt được" })).toBeInTheDocument();
  });

  it("says which tickets have not gone to their customer, a press from sending them", async () => {
    const run = runSummary(41, { device: 0, play_date: "2026-10-17" });
    renderToday(overview(), {
      "GET /api/runs": reply([run]),
      "GET /api/tickets": reply([
        ticket("T1", { play_date: "2026-10-17", sent_at: "2026-10-15T07:00:00" }),
        ticket("T2", { play_date: "2026-10-17", slot: "16:00 - 17:00" }),
      ]),
    });

    const morning = within(await screen.findByRole("region", { name: "Sáng nay" }));
    expect(await morning.findByText("Chưa gửi")).toBeInTheDocument();
    expect(morning.getByRole("link", { name: "Gửi vé" })).toHaveAttribute("href", "/tickets");
    expect(screen.getByRole("link", { name: "1 vé chưa gửi khách" })).toHaveAttribute(
      "href",
      "/tickets",
    );
  });

  it("gives why a run failed before it tried a slot", async () => {
    const run = runSummary(41, {
      device: 0,
      status: "failed",
      booked: 0,
      slots: [],
      error: "Run ended: the device froze",
    });
    renderToday(overview(), { "GET /api/runs": reply([run]) });

    const morning = within(await screen.findByRole("region", { name: "Sáng nay" }));
    expect(await morning.findByRole("img", { name: "Không đặt được" })).toBeInTheDocument();
    expect(await screen.findByText("0/2 ca đã đặt")).toBeInTheDocument();
  });

  it("names the day of the last run when none ran this morning", async () => {
    const before = runSummary(40, { started_at: "2026-10-13T05:50:00.000" });
    renderToday(overview(), { "GET /api/runs": reply([before]) });

    expect(await screen.findByRole("region", { name: "Sáng T3 13/10" })).toBeInTheDocument();
  });
});

describe("TodayPage while a run goes on", () => {
  it.each([
    ["scheduled", "Đang đặt sân theo hẹn giờ 06:00"],
    ["dry_run", "Đang chạy thử"],
    ["manual", "Đang đặt sân (chạy thủ công)"],
    ["setup", "Đang thiết lập tự động"],
  ])("names a %s run in the side bar", async (trigger, words) => {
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
