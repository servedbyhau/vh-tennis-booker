import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Overview } from "../api/types";
import i18n from "../i18n";
import { paths } from "../paths";
import { renderApp } from "../test/app";
import { expectNoAxeViolations } from "../test/axe";
import { type Reply, reply, requestsTo } from "../test/backend";
import { overview } from "../test/overview";
import { settings } from "../test/settings";

interface Backend {
  status?: Overview;
  extra?: Record<string, Reply>;
}

/** The Settings page, once the daily switch is drawn. */
// Only stand-in backends here: a real PUT /api/schedule rewrites the Windows task.
async function openSettings({ status = overview(), extra = {} }: Backend = {}) {
  const replies: Record<string, Reply> = {
    "GET /api/status": reply(status),
    "GET /api/settings": reply(settings()),
    "GET /api/runs": reply([]),
    "GET /api/customers": reply([]),
    "GET /api/notifications": reply({ enabled: true, language: "vi" }),
    ...extra,
  };
  const app = renderApp(paths.settings, replies);
  const page = within(screen.getByRole("main"));
  await page.findByRole("switch", { name: "Tự đặt" });
  return { replies, page, ...app };
}

/** The bodies of the requests sent, such as "PUT /api/schedule". */
async function bodies(
  fetch: Awaited<ReturnType<typeof openSettings>>["fetch"],
  key: string,
): Promise<unknown[]> {
  const sent = fetch.mock.calls
    .map(([request]) => request)
    .filter((request) => `${request.method} ${new URL(request.url).pathname}` === key);
  return Promise.all(sent.map((request) => request.clone().json() as Promise<unknown>));
}

/** The status with the schedule switched off. */
function scheduleOff(): Overview {
  const status = overview();
  return { ...status, schedule: { ...status.schedule, enabled: false } };
}

describe("SettingsPage", () => {
  it("holds what is set for the whole PC, with when the PC wakes and books", async () => {
    const { page } = await openSettings();

    const daily = within(page.getByRole("region", { name: "Đặt sân mỗi sáng" }));
    expect(daily.getByRole("switch", { name: "Tự đặt" })).toBeChecked();
    expect(daily.getByText("Máy tính tự thức dậy lúc 05:50 và đặt sân lúc 06:00.")).toBeVisible();
    const notify = within(page.getByRole("region", { name: "Thông báo" }));
    expect(await notify.findByRole("switch", { name: "Thông báo Windows" })).toBeChecked();
    expect(page.getByRole("radiogroup", { name: "Ngôn ngữ" })).toBeVisible();
    expect(page.getByText("Bản đang dùng: 0.6.0")).toBeVisible();
  });

  it("lists the setup steps, each a link to its page", async () => {
    const { page } = await openSettings();

    const steps = within(page.getByRole("region", { name: "Thiết lập máy tính" }));
    expect(steps.getByRole("link", { name: "MuMu Player" })).toHaveAttribute(
      "href",
      `${paths.setup}?step=mumu`,
    );
    expect(steps.getAllByRole("link")).toHaveLength(5);
  });

  it("is worded in English too", async () => {
    await i18n.changeLanguage("en");
    renderApp(paths.settings, {
      "GET /api/status": reply(overview()),
      "GET /api/settings": reply(settings()),
    });
    expect(await screen.findByRole("switch", { name: "Auto-book" })).toBeChecked();
    expect(screen.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
    await i18n.changeLanguage("vi");
  });

  it("has no accessibility violations", async () => {
    await openSettings();
    await expectNoAxeViolations();
  });
});

describe("SettingsPage switches", () => {
  it("switches the result notification at once, in the UI's language", async () => {
    const { page, fetch, replies } = await openSettings();
    replies["PUT /api/notifications"] = reply({ enabled: false, language: "vi" });

    fireEvent.click(await page.findByRole("switch", { name: "Thông báo Windows" }));

    await waitFor(async () =>
      expect(await bodies(fetch, "PUT /api/notifications")).toEqual([
        { enabled: false, language: "vi" },
      ]),
    );
  });

  it("does not turn the daily booking on itself, but asks for it", async () => {
    const { page, fetch, replies } = await openSettings({ status: scheduleOff() });
    const toggle = page.getByRole("switch", { name: "Tự đặt" });
    expect(toggle).not.toBeChecked();
    expect(toggle).toBeEnabled();
    expect(toggle.closest("[class*=remind]")).not.toBeNull();
    replies["PUT /api/schedule"] = reply(overview().schedule);

    fireEvent.click(toggle);

    await waitFor(async () =>
      expect(await bodies(fetch, "PUT /api/schedule")).toEqual([{ enabled: true }]),
    );
  });

  it("says why the daily booking was not switched", async () => {
    const { page } = await openSettings({
      extra: { "PUT /api/schedule": reply({ error: "schedule", detail: "no" }, 502) },
    });
    fireEvent.click(page.getByRole("switch", { name: "Tự đặt" }));
    expect(await page.findByRole("alert")).toHaveTextContent(
      "Không đọc hoặc đổi được lịch hẹn giờ của Windows.",
    );
  });

  it("leaves the daily booking as it is while a run goes on", async () => {
    const { page } = await openSettings({
      status: overview({ running: { trigger: "setup", pid: 4242, since: "21:00:00", runs: [] } }),
    });
    expect(page.getByRole("switch", { name: "Tự đặt" })).toBeDisabled();
  });
});

describe("SettingsPage Zalo and Discord", () => {
  const ZALO = { linked: true, name: "Hậu", enabled: true };
  const DISCORD = { linked: true, name: "Court Booker", enabled: true };
  const UNLINKED = { linked: false, name: null, enabled: true };

  it("switches Zalo off, by the switch alone", async () => {
    const { page, fetch } = await openSettings({
      extra: {
        "GET /api/zalo": reply(ZALO),
        "PUT /api/zalo": reply({ ...ZALO, enabled: false }),
      },
    });
    const toggle = await page.findByRole("switch", { name: "Thông báo Zalo" });
    expect(toggle).toBeChecked();
    expect(page.queryByText(/Hậu/)).not.toBeInTheDocument();

    fireEvent.click(toggle);

    await waitFor(() => expect(requestsTo(fetch, "PUT /api/zalo")).toBe(1));
    expect(await bodies(fetch, "PUT /api/zalo")).toEqual([{ enabled: false }]);
  });

  it("waits for a Zalo bot linked on the setup", async () => {
    const { page } = await openSettings({ extra: { "GET /api/zalo": reply(UNLINKED) } });
    const toggle = await page.findByRole("switch", { name: "Thông báo Zalo" });
    expect(toggle).not.toBeChecked();
    expect(toggle).toBeDisabled();
  });

  it("switches Discord off, by the switch alone", async () => {
    const { page, fetch } = await openSettings({
      extra: {
        "GET /api/discord": reply(DISCORD),
        "PUT /api/discord": reply({ ...DISCORD, enabled: false }),
      },
    });
    const toggle = await page.findByRole("switch", { name: "Thông báo Discord" });
    expect(toggle).toBeChecked();

    fireEvent.click(toggle);

    await waitFor(() => expect(requestsTo(fetch, "PUT /api/discord")).toBe(1));
    expect(await bodies(fetch, "PUT /api/discord")).toEqual([{ enabled: false }]);
  });

  it("waits for a Discord webhook linked on the setup", async () => {
    const { page } = await openSettings({ extra: { "GET /api/discord": reply(UNLINKED) } });
    const toggle = await page.findByRole("switch", { name: "Thông báo Discord" });
    expect(toggle).not.toBeChecked();
    expect(toggle).toBeDisabled();
  });
});
