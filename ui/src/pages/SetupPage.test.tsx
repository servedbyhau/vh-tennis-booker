import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MachineSetup, SetupReport } from "../api/types";
import i18n from "../i18n";
import { renderApp } from "../test/app";
import { expectNoAxeViolations } from "../test/axe";
import { type Reply, reply, requestsTo } from "../test/backend";
import { account, customer } from "../test/customers";
import { overview } from "../test/overview";
import { settings } from "../test/settings";

const BUSY = "Đang có một lượt chạy khác. Hãy chờ nó xong rồi thử lại.";

function machine(index: number, fields: Partial<MachineSetup> = {}): MachineSetup {
  return { mumu_index: index, screen: "ok", performance: "ok", app: "ok", ...fields };
}

/** A PC with MuMu instances 0 and 1, both with the app. */
function report(fields: Partial<SetupReport> = {}): SetupReport {
  return { mumu: "ok", wake_timers: "ok", machines: [machine(0), machine(1)], ...fields };
}

/** Machine 1 books with an account of Anh An. */
const CUSTOMERS = [customer("c1", { accounts: [account("a1", { device: 0 })] })];

const LINKED = { linked: true, name: "Hậu", enabled: true };
const UNLINKED = { linked: false, name: null, enabled: true };

const SYNCED = { on: true, times: ["05:44:00", "05:44:30"] };

interface Backend {
  setup?: Reply;
  keepOn?: boolean;
  customers?: unknown[];
  extra?: Record<string, Reply>;
}

// Only stand-in backends here: a real PUT /api/schedule rewrites the Windows task.
async function openPage(path: string, backend: Backend = {}) {
  const { setup = reply(report()), keepOn = true, customers = CUSTOMERS, extra = {} } = backend;
  const replies: Record<string, Reply> = {
    "GET /api/status": reply(overview()),
    "GET /api/settings": reply(settings()),
    "GET /api/mumu-instances": reply({ indexes: [0, 1] }),
    "GET /api/setup": setup,
    "GET /api/keep-on": reply({ on: keepOn, modern_standby: false }),
    "GET /api/time-sync": reply(SYNCED),
    "GET /api/customers": reply(customers),
    "GET /api/runs": reply([]),
    "GET /api/notifications": reply({ enabled: true, language: "vi" }),
    "GET /api/zalo": reply(LINKED),
    "GET /api/discord": reply(UNLINKED),
    ...extra,
  };
  const app = renderApp(path, replies);
  const [first] = await screen.findAllByRole("region", { name: /./ });
  const step = within(first as HTMLElement);
  return { replies, step, ...app };
}

/** The step shown, once its title is the one asked. */
async function stepNamed(name: string) {
  return within(await screen.findByRole("region", { name }));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 15, 10, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("SetupPage", () => {
  it("opens on the first step not done, and tells how many are", async () => {
    const { router } = await openPage("/settings/setup", {
      setup: reply(report({ machines: [machine(0, { app: "user" }), machine(1)] })),
    });

    const app = await stepNamed("App Vinhomes");
    expect(app.getByText("Bước 3/5")).toBeVisible();
    expect(app.getByText("Chưa có app")).toBeVisible();
    expect(screen.getByText("4/5 bước xong")).toBeVisible();
    expect(router.state.location.search).toBe("?step=app");
    const steps = within(screen.getByRole("list", { name: "Các bước" }));
    expect(steps.getByRole("button", { name: /App Vinhomes/ })).toHaveTextContent("Cần làm");
    expect(steps.getByRole("button", { name: /MuMu Player/ })).toHaveTextContent("Xong");
  });

  it("goes from step to step", async () => {
    await openPage("/settings/setup?step=mumu");
    const mumu = await stepNamed("MuMu Player");
    expect(mumu.getByText("Đã có MuMu Player")).toBeVisible();

    fireEvent.click(mumu.getByRole("button", { name: "Bước tiếp" }));
    const app = await stepNamed("App Vinhomes");
    fireEvent.click(app.getByRole("button", { name: "Bước trước" }));
    await stepNamed("MuMu Player");

    fireEvent.click(screen.getByRole("button", { name: /Gửi về Discord/ }));
    const discord = await stepNamed("Gửi về Discord");
    expect(discord.getByRole("link", { name: "Xong, về Hôm nay" })).toHaveAttribute("href", "/");
  });

  it("checks again on demand, and says why the checks waited", async () => {
    const { fetch, replies } = await openPage("/settings/setup?step=mumu");
    await stepNamed("MuMu Player");
    replies["GET /api/setup"] = reply({ error: "lock_held", detail: "busy" }, 409);

    fireEvent.click(screen.getByRole("button", { name: "Kiểm tra lại" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(BUSY);
    expect(requestsTo(fetch, "GET /api/setup")).toBe(2);
  });

  it("is worded in English too", async () => {
    await i18n.changeLanguage("en");
    await openPage("/settings/setup?step=power");
    const power = await stepNamed("Windows");
    expect(power.getByText("Step 1 of 5")).toBeVisible();
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
  });
});

describe("SetupPage steps", () => {
  it("keeps the PC on while plugged in, and gives the values back when off", async () => {
    const { fetch, replies } = await openPage("/settings/setup?step=power", { keepOn: false });
    const power = await stepNamed("Windows");
    const toggle = await power.findByRole("switch", { name: "Giữ máy luôn chạy" });
    expect(toggle).not.toBeChecked();
    replies["PUT /api/keep-on"] = reply({ on: true, modern_standby: false });

    fireEvent.click(toggle);

    await waitFor(() => expect(toggle).toBeChecked());
    expect(requestsTo(fetch, "PUT /api/keep-on")).toBe(1);
    expect(power.getByText(/màn hình tắt theo cài đặt của bạn$/)).toBeVisible();
  });

  it("syncs the clock once Windows' question is answered", async () => {
    const { fetch } = await openPage("/settings/setup?step=power", {
      extra: {
        "GET /api/time-sync": reply({ on: false, times: [] }),
        "PUT /api/time-sync": reply(SYNCED),
      },
    });
    const power = await stepNamed("Windows");
    const toggle = await power.findByRole("switch", { name: "Đồng bộ giờ chuẩn" });
    expect(toggle).not.toBeChecked();
    expect(power.getByText("Windows hỏi quyền quản trị một lần")).toBeVisible();
    const steps = within(screen.getByRole("list", { name: "Các bước" }));
    expect(steps.getByRole("button", { name: /^\d?Windows/ })).toHaveTextContent("Cần làm");

    fireEvent.click(toggle);

    await waitFor(() => expect(toggle).toBeChecked());
    expect(requestsTo(fetch, "PUT /api/time-sync")).toBe(1);
    expect(power.getByText("Chỉnh giờ theo time.google.com lúc 05:44:00, 05:44:30")).toBeVisible();
  });

  it("says nothing changed when Windows' question was declined", async () => {
    await openPage("/settings/setup?step=power", {
      extra: {
        "GET /api/time-sync": reply({ on: false, times: [] }),
        "PUT /api/time-sync": reply({ error: "time_sync_declined", detail: "no" }, 409),
      },
    });
    const power = await stepNamed("Windows");

    fireEvent.click(await power.findByRole("switch", { name: "Đồng bộ giờ chuẩn" }));

    expect(await power.findByText(/^Windows chưa được cho quyền quản trị/)).toBeVisible();
    expect(power.getByRole("switch", { name: "Đồng bộ giờ chuẩn" })).not.toBeChecked();
  });

  it("says how to install MuMu Player when the PC has none", async () => {
    await openPage("/settings/setup", { setup: reply(report({ mumu: "user", machines: [] })) });
    const mumu = await stepNamed("MuMu Player");
    expect(mumu.getByText("Chưa có MuMu Player")).toBeVisible();
    expect(mumu.getByText(/^Tải ở mumuplayer.com/)).toBeVisible();
    // Its machines come once MuMu Player is there.
    expect(mumu.queryByRole("button", { name: "Tạo máy ảo" })).not.toBeInTheDocument();
  });

  it("tells each machine, and one switched off stays off", async () => {
    await openPage("/settings/setup?step=mumu", {
      setup: reply(report({ machines: [machine(0, { performance: "fixable" }), machine(1)] })),
    });
    const machines = await stepNamed("MuMu Player");
    expect(machines.getByText("Tự chỉnh 2 nhân, 2 GB, 540×1600 khi chạy")).toBeVisible();
    expect(machines.getByText("2 nhân · 2 GB · 540×1600 · đang tắt")).toBeVisible();
    expect(machines.getByRole("button", { name: "Tạo máy ảo" })).toBeEnabled();
  });

  it("opens each machine, and says why one did not", async () => {
    const { fetch } = await openPage("/settings/setup?step=mumu", {
      extra: {
        "POST /api/machines/0/open": { status: 204, body: null },
        "POST /api/machines/1/open": reply({ error: "lock_held", detail: "busy" }, 409),
      },
    });
    const machines = await stepNamed("MuMu Player");

    fireEvent.click(machines.getByRole("button", { name: "Mở MuMu 0 để xem màn hình" }));
    await waitFor(() => expect(requestsTo(fetch, "POST /api/machines/0/open")).toBe(1));
    fireEvent.click(machines.getByRole("button", { name: "Mở MuMu 1 để xem màn hình" }));

    expect(await machines.findByText(BUSY)).toBeVisible();
  });

  it("opens no machine while a run uses them", async () => {
    const running = { trigger: "scheduled", pid: 1, since: "2026-10-15T05:45:00", runs: [] };
    await openPage("/settings/setup?step=mumu", {
      extra: { "GET /api/status": reply({ ...overview(), running }) },
    });
    const machines = await stepNamed("MuMu Player");

    expect(machines.getByRole("button", { name: "Mở MuMu 0 để xem màn hình" })).toBeDisabled();
  });

  it("makes the MuMu instance of a machine that has none, after a question", async () => {
    const TASK = { code: null, machine: 0, started_at: "2026-10-15T10:00:00" };
    const { fetch } = await openPage("/settings/setup?step=mumu", {
      extra: {
        "POST /api/machines/new": reply({ ...TASK, running: true, exit_code: null }, 202),
        "GET /api/machines/new": reply({ ...TASK, running: false, exit_code: 0 }),
      },
    });
    const machines = await stepNamed("MuMu Player");

    fireEvent.click(machines.getByRole("button", { name: "Tạo máy ảo" }));
    expect(machines.getByText(/^Nhân bản máy ảo của Máy 1/)).toBeVisible();
    fireEvent.click(machines.getByRole("button", { name: "Tạo" }));

    await waitFor(() => expect(requestsTo(fetch, "POST /api/machines/new")).toBe(1));
    // Once made, MuMu's instances and the checks are read again.
    await waitFor(() => expect(requestsTo(fetch, "GET /api/setup")).toBe(2), { timeout: 4000 });
  });

  it("says the PC lacks the RAM for another machine, and does not offer it", async () => {
    await openPage("/settings/setup?step=mumu", {
      extra: { "GET /api/machines/room": reply({ room: false, reason: "ram" }) },
    });
    const machines = await stepNamed("MuMu Player");

    expect(await machines.findByText(/^Máy tính không đủ RAM cho máy ảo này/)).toBeVisible();
    expect(machines.getByRole("button", { name: "Tạo máy ảo" })).toBeDisabled();
  });

  it("installs the app from a file and checks again once done", async () => {
    const APP_TASK = { code: null, machine: 0, started_at: "2026-10-15T09:12:00" };
    const { fetch } = await openPage("/settings/setup?step=app", {
      extra: {
        "POST /api/app/install": reply({ ...APP_TASK, running: true, exit_code: null }, 202),
        "GET /api/app/install": reply({ ...APP_TASK, running: false, exit_code: 0 }),
      },
    });
    const app = await stepNamed("App Vinhomes");

    fireEvent.change(app.getByLabelText("File APK hoặc XAPK của app Vinhomes"), {
      target: { files: [new File(["PK"], "vinhomes.xapk")] },
    });

    expect(
      await app.findByText("Đã cài app Vinhomes vào mọi máy ảo.", {}, { timeout: 4000 }),
    ).toBeVisible();
    await waitFor(() => expect(requestsTo(fetch, "GET /api/setup")).toBe(2));
  });

  it("offers to open a machine whose app is not known yet", async () => {
    const { fetch } = await openPage("/settings/setup?step=app", {
      setup: reply(report({ machines: [machine(0, { app: "unknown" })] })),
      extra: { "POST /api/machines/0/open": { status: 204, body: null } },
    });
    const app = await stepNamed("App Vinhomes");
    expect(app.getByText("Chưa biết · mở máy để kiểm tra")).toBeVisible();

    fireEvent.click(app.getByRole("button", { name: "Mở MuMu 0 để xem màn hình" }));

    await waitFor(() => expect(requestsTo(fetch, "POST /api/machines/0/open")).toBe(1));
  });

  it("links a Zalo bot from its token, once someone wrote to it", async () => {
    const { fetch } = await openPage("/settings/setup?step=zalo", {
      extra: {
        "GET /api/zalo": reply(UNLINKED),
        "POST /api/zalo/link": reply(LINKED),
      },
    });
    const zalo = await stepNamed("Gửi về Zalo");
    const form = within(await zalo.findByRole("form", { name: "Gửi về Zalo" }));
    expect(form.getByText(/^Nhắn một tin bất kỳ cho bot/)).toBeVisible();
    expect(form.getByRole("button", { name: "Kết nối" })).toBeDisabled();

    fireEvent.change(form.getByLabelText("Token của bot"), { target: { value: " 1234:abc-xyz " } });
    fireEvent.click(form.getByRole("button", { name: "Kết nối" }));

    expect(await zalo.findByText("Gửi cho Hậu")).toBeVisible();
    const sent = fetch.mock.calls
      .map(([request]) => request)
      .filter((request) => request.method === "POST" && request.url.endsWith("/api/zalo/link"));
    expect(await Promise.all(sent.map((request) => request.clone().json()))).toEqual([
      { token: "1234:abc-xyz" },
    ]);
    // Sending is switched in the Settings, not here.
    expect(zalo.queryByRole("switch")).not.toBeInTheDocument();
  });

  it("links a Discord webhook from its URL, then tests and unlinks it", async () => {
    const hook = { linked: true, name: "Court Booker", enabled: true };
    const { fetch } = await openPage("/settings/setup?step=discord", {
      extra: {
        "POST /api/discord/link": reply(hook),
        "POST /api/discord/test": { status: 204, body: null },
        "DELETE /api/discord": { status: 204, body: null },
      },
    });
    const discord = await stepNamed("Gửi về Discord");
    const form = within(await discord.findByRole("form", { name: "Gửi về Discord" }));
    expect(form.getByRole("button", { name: "Kết nối" })).toBeDisabled();
    const url = "https://discord.com/api/webhooks/1/abc";

    fireEvent.change(form.getByLabelText("URL Webhook"), { target: { value: ` ${url} ` } });
    fireEvent.click(form.getByRole("button", { name: "Kết nối" }));

    expect(await discord.findByText("Gửi qua webhook Court Booker")).toBeVisible();
    const sent = fetch.mock.calls
      .map(([request]) => request)
      .filter((request) => request.method === "POST" && request.url.endsWith("/api/discord/link"));
    expect(await Promise.all(sent.map((request) => request.clone().json()))).toEqual([{ url }]);

    fireEvent.click(discord.getByRole("button", { name: "Gửi tin thử qua Discord" }));
    expect(await discord.findByText("Đã gửi tin thử")).toBeVisible();
    fireEvent.click(discord.getByRole("button", { name: "Bỏ kết nối Discord" }));
    fireEvent.click(discord.getByRole("button", { name: "Bỏ" }));
    await waitFor(() => expect(requestsTo(fetch, "DELETE /api/discord")).toBe(1));
  });

  it("says why a Discord link failed", async () => {
    await openPage("/settings/setup?step=discord", {
      extra: {
        "POST /api/discord/link": reply({ error: "discord_url", detail: "no webhook" }, 400),
      },
    });
    const discord = await stepNamed("Gửi về Discord");
    const form = within(await discord.findByRole("form", { name: "Gửi về Discord" }));
    fireEvent.change(form.getByLabelText("URL Webhook"), { target: { value: "https://x.y/z" } });
    fireEvent.click(form.getByRole("button", { name: "Kết nối" }));

    expect(await form.findByRole("alert")).toHaveTextContent(/không phải URL Webhook của Discord/);
  });

  it("says why a Zalo link failed", async () => {
    await openPage("/settings/setup?step=zalo", {
      extra: {
        "GET /api/zalo": reply(UNLINKED),
        "POST /api/zalo/link": reply({ error: "zalo_no_message", detail: "none" }, 409),
      },
    });
    const zalo = await stepNamed("Gửi về Zalo");
    const form = within(await zalo.findByRole("form", { name: "Gửi về Zalo" }));
    fireEvent.change(form.getByLabelText("Token của bot"), { target: { value: "1234:abc-xyz" } });
    fireEvent.click(form.getByRole("button", { name: "Kết nối" }));

    expect(await form.findByRole("alert")).toHaveTextContent(/^Chưa thấy tin nhắn nào gửi cho bot/);
  });

  it("sends a Zalo test, and unlinks after a question", async () => {
    const { fetch } = await openPage("/settings/setup?step=zalo", {
      extra: {
        "POST /api/zalo/test": { status: 204, body: null },
        "DELETE /api/zalo": { status: 204, body: null },
      },
    });
    const zalo = await stepNamed("Gửi về Zalo");

    fireEvent.click(await zalo.findByRole("button", { name: "Gửi tin thử qua Zalo" }));
    expect(await zalo.findByText("Đã gửi tin thử")).toBeVisible();

    fireEvent.click(zalo.getByRole("button", { name: "Bỏ kết nối Zalo" }));
    expect(zalo.getByText("Bỏ kết nối? Muốn nối lại cần token.")).toBeVisible();
    expect(requestsTo(fetch, "DELETE /api/zalo")).toBe(0);
    fireEvent.click(zalo.getByRole("button", { name: "Bỏ" }));
    await waitFor(() => expect(requestsTo(fetch, "DELETE /api/zalo")).toBe(1));
  });
});

describe("SetupPage from the Today page", () => {
  it("counts a step a booking lacks in the header, and the Today page leads to it", async () => {
    const { router } = await openPage("/", {
      setup: reply(report({ machines: [machine(0, { app: "user" }), machine(1)] })),
      keepOn: false,
    });

    const link = await screen.findByRole("link", { name: "Hôm nay, 1 việc chặn lượt 06:00" });
    expect(link).toHaveTextContent("1");
    expect(await screen.findByText("Chưa có app")).toBeVisible();
    expect(screen.getByTitle("Máy ảo chưa có app Vinhomes.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Cài app" }));

    await waitFor(() => expect(router.state.location.search).toBe("?step=app"));
    expect(router.state.location.pathname).toBe("/settings/setup");
  });

  it("checks no more on each focus outside the Setup page", async () => {
    const { fetch } = await openPage("/");
    await waitFor(() => expect(requestsTo(fetch, "GET /api/setup")).toBe(1));

    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));

    expect(requestsTo(fetch, "GET /api/setup")).toBe(1);
  });
});

describe("SetupPage accessibility", () => {
  it("breaks no rule", async () => {
    await openPage("/settings/setup?step=mumu");
    await expectNoAxeViolations();
  });
});
