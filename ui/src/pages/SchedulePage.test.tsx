import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Overview, RunSummary } from "../api/types";
import i18n from "../i18n";
import { paths } from "../paths";
import { renderApp } from "../test/app";
import { expectNoAxeViolations } from "../test/axe";
import { type Reply, reply, requestsTo } from "../test/backend";
import { account, customer } from "../test/customers";
import { overview } from "../test/overview";
import { runSummary } from "../test/runs";
import { settings } from "../test/settings";

const BUSY = "Đang có một lượt chạy khác. Hãy chờ nó xong rồi thử lại.";

/** A dry run of 15/10 at 09:12, as GET /api/runs?dry_run=true gives it. */
function dryRun(fields: Partial<RunSummary> = {}): RunSummary {
  return runSummary(31, {
    trigger: "dry_run",
    dry_run: true,
    started_at: "2026-10-15T09:12:00.000",
    finished_at: "2026-10-15T09:13:02.000",
    ...fields,
  });
}

interface Backend {
  status?: Overview;
  runs?: RunSummary[];
  extra?: Record<string, Reply>;
  path?: string;
}

/** The schedule page, once its dry run is drawn. */
// Only stand-in backends here: a real PUT /api/schedule rewrites the Windows task.
async function openSchedule({
  status = overview(),
  runs = [],
  extra = {},
  path = paths.schedule,
}: Backend = {}) {
  const replies: Record<string, Reply> = {
    "GET /api/status": reply(status),
    "GET /api/settings": reply(settings()),
    "GET /api/runs": reply(runs),
    "GET /api/accounts": reply([]),
    "GET /api/customers": reply([]),
    "GET /api/notifications": reply({ enabled: true, language: "vi" }),
    ...extra,
  };
  const app = renderApp(path, replies);
  const page = within(screen.getByRole("main"));
  const tryIt = within(await page.findByRole("region", { name: "Chạy ngay" }));
  await tryIt.findByRole("button", { name: "Chạy thử" });
  return { replies, page, tryIt, ...app };
}

/** The machines' cards. */
async function cards() {
  return within(await screen.findByRole("group", { name: "Máy" }));
}

beforeEach(() => {
  // "Today" is 15/10.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 15, 10, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("SchedulePage machines", () => {
  it("shows the first machine at first, its account on its card, then what it books", async () => {
    const { page } = await openSchedule();
    const machines = await cards();
    // Only the first books here: the others have no account line.
    expect(await machines.findAllByRole("button", { name: /^Tài khoản/ })).toHaveLength(1);
    // The first always books, so it has no switch; the others have theirs on their cards.
    expect(machines.getAllByRole("switch").map((item) => item.getAttribute("aria-label"))).toEqual([
      "Đặt sân bằng máy 2 (MuMu 1)",
      "Đặt sân bằng máy 3 (MuMu 2)",
    ]);
    expect(page.getByRole("region", { name: "Lần đặt tiếp theo" })).toBeInTheDocument();
    expect((await cards()).getByRole("button", { name: /^Máy 1/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("shows the machine pressed and keeps it in the address", async () => {
    const { page, router } = await openSchedule();

    const machines = await cards();
    fireEvent.click(machines.getByRole("button", { name: /^Máy 3/ }));

    expect(machines.getByRole("button", { name: /^Máy 3/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(machines.getByRole("button", { name: /^Máy 1/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(page.getByRole("switch", { name: "Đặt sân bằng máy 3 (MuMu 2)" })).not.toBeChecked();
    expect(router.state.location.search).toBe("?machine=3");
  });

  it("opens the machine the address names", async () => {
    await openSchedule({ path: `${paths.schedule}?machine=2` });

    expect((await cards()).getByRole("button", { name: /^Máy 2/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("names each machine's state on its card, a machine switched off as such", async () => {
    const an = customer("a1", { accounts: [account("b1"), account("b2")] });
    await openSchedule({ extra: { "GET /api/customers": reply([an]) } });

    const machines = await cards();
    const first = await machines.findByRole("button", { name: "Máy 1, Chưa sẵn sàng" });
    expect(first).toBeVisible();
    expect(first).toHaveAccessibleDescription("Chưa chọn tài khoản: máy này sẽ không đặt.");
    // Said on hover of its mark, not in words on the card.
    expect(screen.getByText("Chưa chọn tài khoản: máy này sẽ không đặt.")).not.toBeVisible();
    expect(machines.getByRole("button", { name: "Máy 2, Đang tắt" })).toBeVisible();
  });

  it("tells on hover why a quota read took a machine's account off", async () => {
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
    await openSchedule({
      status: overview({ released: [released] }),
      extra: { "GET /api/customers": reply([an]) },
    });

    const why = "Nhóm An · Căn A đã hết hẳn lượt tháng 10/2026: đã gỡ khỏi máy lúc 06:03 T5 15/10.";
    const first = await (await cards()).findByRole("button", { name: "Máy 1, Chưa sẵn sàng" });
    expect(first).toHaveAccessibleDescription(why);
    expect(within(first).getByTitle(why)).toBeInTheDocument();
    expect(screen.getByText(why)).not.toBeVisible();
  });

  it("marks a machine whose quota could not be read again to look at", async () => {
    const an = customer("a1", {
      accounts: [
        account("b1", {
          device: 0,
          read_at: "2026-10-14T06:03:00.000",
          not_read_at: "2026-10-14T21:07:00.000",
        }),
      ],
    });
    await openSchedule({ extra: { "GET /api/customers": reply([an]) } });

    const first = await (await cards()).findByRole("button", { name: "Máy 1, Cần xem" });
    expect(
      within(first).getByTitle(
        "Hạn mức của tài khoản chưa đọc lại được từ 06:03 T4 14/10: số còn lại có thể đã cũ.",
      ),
    ).toBeInTheDocument();
  });

  it("lets two machines choose the same court and slot without a word", async () => {
    const same = {
      mumu_index: 1,
      slots: ["16:00 - 17:00"],
      subdivision: "",
      sport: "tennis",
      court: "S6 - Sân tennis",
      venue_keyword: "Origami",
      days: [],
    };
    await openSchedule({ extra: { "GET /api/settings": reply(settings({ instances: [same] })) } });

    expect(await screen.findByRole("button", { name: "16:00–17:00, thứ tự 2" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByText(/chỉ một máy được/)).not.toBeInTheDocument();
  });

  it("is worded in English too", async () => {
    await i18n.changeLanguage("en");
    renderApp(paths.schedule, {
      "GET /api/status": reply(overview()),
      "GET /api/settings": reply(settings()),
      "GET /api/customers": reply([]),
    });
    // Named for screen readers; the header names it on screen.
    expect(await screen.findByRole("heading", { level: 1, name: "Schedule" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Dry run" })).toBeVisible();
    await i18n.changeLanguage("vi");
  });

  it("has no accessibility violations", async () => {
    await openSchedule();
    await (await cards()).findByRole("button", { name: /^Tài khoản/ });
    await expectNoAxeViolations();
  });
});

describe("SchedulePage while a run goes on", () => {
  it("leaves the machines as they are", async () => {
    const { page } = await openSchedule({
      status: overview({ running: { trigger: "setup", pid: 4242, since: "21:00:00", runs: [] } }),
    });
    fireEvent.click((await cards()).getByRole("button", { name: /^Máy 2/ }));
    expect(page.getByRole("switch", { name: /^Đặt sân bằng máy 2/ })).toBeDisabled();
    expect(page.getByRole("button", { name: "Mở MuMu 1 để xem màn hình" })).toBeDisabled();
  });

  it("keeps the next booking in view during auto setup, its dry run locked", async () => {
    const { page, tryIt } = await openSchedule({
      status: overview({ running: { trigger: "setup", pid: 4242, since: "21:00:00", runs: [] } }),
    });

    expect(page.getByRole("region", { name: "Lần đặt tiếp theo" })).toBeInTheDocument();
    expect(tryIt.getByText("Chạy thử tạm khóa cho tới khi xong")).toBeVisible();
    expect(tryIt.getByRole("button", { name: "Chạy thử" })).toBeDisabled();
  });

  it("shows a booking as it goes in place of the choices", async () => {
    const { page } = await openSchedule({
      status: overview({ running: { trigger: "dry_run", pid: 4242, since: null, runs: [] } }),
    });

    expect(await page.findByRole("region", { name: "Đang chuẩn bị" })).toBeInTheDocument();
    expect(page.queryByRole("region", { name: "Lần đặt tiếp theo" })).not.toBeInTheDocument();
  });
});

describe("SchedulePage open button", () => {
  it("opens the machine shown", async () => {
    const opened = reply(null, 204);
    const { page, fetch } = await openSchedule({
      extra: { "POST /api/machines/2/open": opened },
    });
    fireEvent.click((await cards()).getByRole("button", { name: /^Máy 3/ }));

    fireEvent.click(page.getByRole("button", { name: "Mở MuMu 2 để xem màn hình" }));

    await waitFor(() => expect(requestsTo(fetch, "POST /api/machines/2/open")).toBe(1));
  });

  it("says why it could not open it", async () => {
    const held = reply({ error: "lock_held", detail: "Another run is in progress" }, 409);
    const { page } = await openSchedule({ extra: { "POST /api/machines/0/open": held } });
    fireEvent.click(await page.findByRole("button", { name: "Mở MuMu 0 để xem màn hình" }));
    expect(await page.findByRole("alert")).toHaveTextContent(BUSY);
  });

  it("is not there for a machine without its MuMu instance", async () => {
    const { page } = await openSchedule({
      extra: { "GET /api/mumu-instances": reply({ indexes: [0] }) },
    });
    expect(await page.findAllByText("Chưa có máy ảo MuMu")).toHaveLength(2);
    expect(
      page
        .getAllByRole("button", { name: /^Mở MuMu/ })
        .map((item) => item.getAttribute("aria-label")),
    ).toEqual(["Mở MuMu 0 để xem màn hình"]);
  });

  it("leads a machine without its MuMu instance to the setup when switched on", async () => {
    const { page, router, fetch } = await openSchedule({
      extra: { "GET /api/mumu-instances": reply({ indexes: [0] }) },
    });
    await page.findAllByText("Chưa có máy ảo MuMu");

    fireEvent.click(page.getByRole("switch", { name: /^Đặt sân bằng máy 2/ }));

    await waitFor(() => expect(router.state.location.pathname).toBe(paths.setup));
    expect(router.state.location.search).toBe("?step=mumu");
    expect(requestsTo(fetch, "PUT /api/instances/1")).toBe(0);
  });
});

describe("SchedulePage dry run", () => {
  it("names its part in two words, without a description", async () => {
    const { page } = await openSchedule();
    expect(page.queryByText(/như lượt 06:00/)).not.toBeInTheDocument();
    expect(page.queryByText(/Mỗi máy đặt/)).not.toBeInTheDocument();
  });

  it("offers a first dry run while the app takes bookings", async () => {
    const { tryIt } = await openSchedule();
    expect(await tryIt.findByText("Chưa chạy thử lần nào")).toBeVisible();
    const button = tryIt.getByRole("button", { name: "Chạy thử" });
    expect(button).toBeEnabled();
    expect(button.parentElement).not.toHaveAttribute("title");
  });

  it("offers none while the app is closed, and says when it may", async () => {
    vi.setSystemTime(new Date(2026, 9, 15, 21, 30));
    const { tryIt } = await openSchedule();

    const button = tryIt.getByRole("button", { name: "Chạy thử" });
    expect(button).toBeDisabled();
    expect(button.parentElement).toHaveAttribute(
      "title",
      "Chạy thử được từ 06:05 đến 21:00, khi app Vinhomes nhận đặt sân.",
    );
  });

  it("says when the last one passed", async () => {
    const { tryIt, fetch } = await openSchedule({ runs: [dryRun()] });
    expect(await tryIt.findByText("Lần cuối: T5 15/10 09:12")).toBeVisible();
    expect(tryIt.getByRole("img", { name: "Thành công" })).toBeInTheDocument();
    const asked = fetch.mock.calls.map(([request]) => new URL(request.url).search);
    expect(asked).toContain("?dry_run=true&limit=1");
  });

  it("says why the last one did not pass", async () => {
    const full = { ok: false, reason: "Slot 15:00 - 16:00 is fully booked" };
    const slots = dryRun().slots.map((slot, index) => (index === 0 ? { ...slot, ...full } : slot));
    const { tryIt } = await openSchedule({
      runs: [dryRun({ status: "partial", booked: 1, slots })],
    });
    expect(await tryIt.findByRole("img", { name: "Không qua: Hết chỗ" })).toHaveAttribute(
      "title",
      "Hết chỗ",
    );
    expect(tryIt.queryByText("Hết chỗ")).not.toBeInTheDocument();
  });

  it("starts one", async () => {
    const started = reply({ pid: 4242, started_at: "2026-10-15T10:00:00.000" }, 202);
    const { tryIt, fetch } = await openSchedule({
      extra: { "POST /api/runs/dry-run": started },
    });
    fireEvent.click(tryIt.getByRole("button", { name: "Chạy thử" }));
    await waitFor(() => expect(requestsTo(fetch, "POST /api/runs/dry-run")).toBe(1));
  });

  it("says why one could not start", async () => {
    const held = reply({ error: "lock_held", detail: "Another run is in progress" }, 409);
    const { tryIt } = await openSchedule({ extra: { "POST /api/runs/dry-run": held } });
    fireEvent.click(tryIt.getByRole("button", { name: "Chạy thử" }));
    expect(await tryIt.findByRole("alert")).toHaveTextContent(BUSY);
  });
});

describe("SchedulePage book now", () => {
  it("books for real after a question, while the app takes bookings", async () => {
    vi.setSystemTime(new Date(2026, 9, 15, 14, 0));
    const { tryIt, fetch } = await openSchedule({
      extra: { "POST /api/runs/now": reply({ pid: 1, started_at: "2026-10-15T14:00:00" }, 202) },
    });

    fireEvent.click(tryIt.getByRole("button", { name: "Đặt ngay" }));
    expect(tryIt.getByText(/^Đặt sân thật ngay bây giờ\?/)).toBeVisible();
    expect(requestsTo(fetch, "POST /api/runs/now")).toBe(0);
    fireEvent.click(tryIt.getByRole("button", { name: "Đặt" }));

    await waitFor(() => expect(requestsTo(fetch, "POST /api/runs/now")).toBe(1));
  });

  it("cannot book now while the app is closed", async () => {
    vi.setSystemTime(new Date(2026, 9, 15, 22, 0));
    const { tryIt } = await openSchedule();

    const button = tryIt.getByRole("button", { name: "Đặt ngay" });
    expect(button).toBeDisabled();
    expect(button.parentElement).toHaveAttribute("title", expect.stringMatching(/đến 21:00/));
  });
});
