import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Ticket } from "../../api/types";
import i18n from "../../i18n";
import { paths } from "../../paths";
import { renderApp } from "../../test/app";
import { expectNoAxeViolations } from "../../test/axe";
import { type Reply, reply, requestsTo } from "../../test/backend";
import { account, customer } from "../../test/customers";
import { step } from "../../test/liveSocket";
import { overview } from "../../test/overview";
import { settings } from "../../test/settings";
import { pressBeside } from "../../test/dialog";
import { ticket } from "../../test/tickets";
import { TOO_LATE } from "./cancelling";

const AN = { customer: "Anh An", account: "Căn A" };
const BINH = { customer: "Chị Bình", account: "0900000044" };

/** Two customers' tickets of October around 15/10, with made-up codes. */
const TICKETS = [
  ticket("1000004", {
    play_date: "2026-10-17",
    device: 1,
    court: "S9 - Sân Pickleball",
    ...BINH,
  }),
  ticket("1000003", { slot: "19:00 - 20:00", has_photo: false, status: "processing", ...AN }),
  ticket("1000002", { slot: "18:00 - 19:00", ...AN }),
  ticket("1000001", { slot: "08:00 - 09:00", status: "cancelled", has_photo: false, ...AN }),
  ticket("1000000", { play_date: "2026-10-12", status: "other", status_text: "Đã sử dụng" }),
];

/** The tickets of TICKETS to come, a card each: Anh An's two hours on 16/10, Chị Bình's on 17/10. */
const S6 = "18:00–19:00 · Tennis S6";
const S6_LATE = "19:00–20:00 · Tennis S6";
const S9 = "18:00–19:00 · Pickleball S9";

/** Their cards, as their words show: hour, court (with its sport: the month holds two), whose. */
const CARDS = {
  s6: "18:00–19:00 Tennis S6 Căn A · Anh An",
  s6Late: "19:00–20:00 Tennis S6 Căn A · Anh An Đang xử lý",
  s9: "18:00–19:00 Pickleball S9 0900000044 · Chị Bình",
};

/** The days of TICKETS, as their kind "All" lists them. */
const ALL_DAYS = ["Thứ Hai 12/10", "Thứ Sáu 16/10", "Thứ Bảy 17/10"];

/** Open the tickets page with `tickets`. */
async function openTab(tickets: Ticket[] = TICKETS, extra: Record<string, Reply> = {}) {
  const app = renderApp(paths.tickets, {
    "GET /api/status": reply(overview()),
    "GET /api/settings": reply(settings()),
    "GET /api/runs": reply([]),
    "GET /api/tickets": reply(tickets),
    ...extra,
  });
  await screen.findByRole("region", { name: "Vé" });
  return app;
}

function panel() {
  return screen.getByRole("region", { name: "Vé" });
}

/** The words of `element` as they show, piece by piece, without those for screen readers alone. */
function seen(element: Element): string {
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll(".visually-hidden, .sr-only").forEach((hidden) => hidden.remove());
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

/**
 * Each day listed: its date, then the words of each of its cards, its cancelled ones last, or
 * the line saying it has none.
 */
async function days() {
  await within(panel()).findByRole("list", { name: "Các ngày trong tháng" });
  return within(panel())
    .queryAllByRole("region")
    .filter((part) => within(part).queryByRole("heading", { level: 3 }) !== null)
    .map((day) => [
      day.getAttribute("aria-label"),
      ...within(day).queryAllByRole("article").map(seen),
      ...within(day).queryAllByRole("group", { name: "Đã hủy" }).map(seen),
      ...within(day).queryAllByText(NONE).map(seen),
    ]);
}

/** The line of a day listed without tickets. */
const NONE = "Chưa có vé.";

/** The dates of the days listed with tickets. */
async function filledDays() {
  return (await days()).filter((day) => day[1] !== NONE && day.length > 1).map(([day]) => day);
}

/** The words of each card of the day `date` ("Thứ Sáu 16/10"). */
async function cardsOf(date: string) {
  await days();
  return listedDay(date).queryAllByRole("article").map(seen);
}

/** The dates of the days listed. */
async function dayNames() {
  return (await days()).map(([day]) => day);
}

/** The day of `date` ("Thứ Sáu 16/10") as listed. */
function listedDay(date: string) {
  return within(within(panel()).getByRole("region", { name: date }));
}

/** The card of the ticket `name` ("18:00–19:00 · Tennis S6"). */
function card(name: string) {
  return within(within(panel()).getByRole("article", { name }));
}

/** The menu of the ticket `name`, opened. */
function menuOf(name: string) {
  fireEvent.click(card(name).getByRole("button", { name: "Việc khác" }));
  return within(screen.getByRole("menu", { name: "Việc khác" }));
}

/** The days of the month in a row. */
function calendar() {
  return within(within(panel()).getByRole("list", { name: "Các ngày trong tháng" }));
}

/** The month shown and the buttons that change it. */
function picker() {
  return within(within(panel()).getByRole("group", { name: "Tháng" }));
}

/** The filters of the list, by what each filters. */
const FILTERS = { kind: "Loại vé", customer: "Vé của khách", sport: "Môn" } as const;

/** The button of the filter `name` ("Loại vé"), named by its choice in force then by it. */
function filter(name: string) {
  return within(panel()).getByRole("button", { name: new RegExp(` ${name}$`) });
}

/** The choice in force of the filter `name`, as it shows: "Sắp tới". */
function inForce(name: string) {
  return seen(filter(name));
}

/** Choose `option` ("Tất cả") in the filter `name`. */
function choose(name: string, option: string) {
  fireEvent.click(filter(name));
  fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: option }));
}

/** The choices of the filter `name` as they drop down, closed again after. */
function choices(name: string) {
  fireEvent.click(filter(name));
  const list = screen.getByRole("listbox");
  const words = within(list).getAllByRole("option").map(seen);
  fireEvent.keyDown(list, { key: "Escape" });
  return words;
}

/** The months of the tickets asked for, in order. */
function monthsRead(fetch: ReturnType<typeof renderApp>["fetch"]) {
  return fetch.mock.calls
    .map(([request]) => new URL(request.url))
    .filter((url) => url.pathname === "/api/tickets")
    .map((url) => url.searchParams.get("month"));
}

/** The bodies of the requests sent with `method`, in order. */
function bodies(fetch: ReturnType<typeof renderApp>["fetch"], method: string) {
  return Promise.all(
    fetch.mock.calls
      .map(([request]) => request)
      .filter((request) => request.method === method)
      .map((request): Promise<unknown> => request.clone().json()),
  );
}

/** The part of the card of the ticket `name` that opens it. */
async function opener(name: string) {
  const found = await within(panel()).findByRole("article", { name });
  return within(found).getByRole("button", { name: new RegExp(`^${name.slice(0, 5)}`) });
}

/** Open the ticket `name`, then move on to the one of `hour` ("19:00") if given. */
async function openTicket(name: string, hour?: string) {
  fireEvent.click(await opener(name));
  const dialog = screen.getByRole("dialog");
  // Its other hours are a step on in the dialog.
  for (let step = 0; hour !== undefined && step < 5; step++) {
    if (screen.queryByRole("dialog", { name: new RegExp(`^${hour}`) }) !== null) {
      break;
    }
    fireEvent.keyDown(dialog, { key: "ArrowRight" });
  }
  return dialog;
}

/** Put a box on each ticket ("Chọn nhiều"), or take them away. */
function selectMany() {
  fireEvent.click(within(panel()).getByRole("button", { name: "Chọn nhiều" }));
}

/** Tick every ticket listed, their boxes put on first if need be. */
function tickAll() {
  if (within(panel()).queryByRole("checkbox", { name: "Chọn tất cả" }) === null) {
    selectMany();
  }
  fireEvent.click(within(panel()).getByRole("checkbox", { name: "Chọn tất cả" }));
}

/** A cancel of several tickets: each in its state, going on unless `exit` is given. */
function cancels(items: [string, string, string?][], exit: number | null = null) {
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

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 15, 9, 30));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Tickets of a month", () => {
  it("lists this month's tickets to come by day at first, each on a card", async () => {
    await openTab();

    expect(await days()).toEqual([
      // Today and the two days after it, each listed.
      ["Thứ Năm 15/10", NONE],
      // A card an hour; a status only when not plainly booked.
      ["Thứ Sáu 16/10", CARDS.s6, CARDS.s6Late],
      ["Thứ Bảy 17/10", CARDS.s9],
    ]);
    expect(listedDay("Thứ Sáu 16/10").getByRole("heading", { level: 3 })).toHaveAccessibleName(
      "Thứ Sáu 16/10 Ngày mai",
    );
    expect(listedDay("Thứ Bảy 17/10").getByRole("heading", { level: 3 })).toHaveAccessibleName(
      "Thứ Bảy 17/10 Ngày kia",
    );
    expect(choices(FILTERS.kind)).toEqual(["Tất cả", "Sắp tới", "Chưa gửi", "Đã qua", "Đã hủy"]);
    expect(inForce(FILTERS.kind)).toBe("Sắp tới");
  });

  it("lists every ticket of the month, a day's cancelled ones folded last, or a kind", async () => {
    await openTab();
    await days();

    choose(FILTERS.kind, "Tất cả");
    expect(await days()).toEqual([
      // The machine it was read on; played, nothing is left to send.
      ["Thứ Hai 12/10", "18:00–19:00 Tennis S6 Máy 1 Đã sử dụng"],
      ["Thứ Sáu 16/10", CARDS.s6, CARDS.s6Late, "1 đã hủy"],
      ["Thứ Bảy 17/10", CARDS.s9],
    ]);
    const fold = listedDay("Thứ Sáu 16/10").getByRole("button", { name: "1 đã hủy" });
    expect(fold).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(fold);
    expect(fold).toHaveAttribute("aria-expanded", "true");
    expect((await days())[1]?.at(-1)).toBe("1 đã hủy 08:00–09:00 Tennis S6 Căn A · Anh An");

    choose(FILTERS.kind, "Đã hủy");
    expect(await days()).toEqual([
      // Listed at once: the day has nothing else.
      ["Thứ Sáu 16/10", "1 đã hủy 08:00–09:00 Tennis S6 Căn A · Anh An"],
    ]);
    choose(FILTERS.kind, "Đã qua");
    expect(await dayNames()).toEqual(["Thứ Hai 12/10"]);
  });

  it("shows every ticket of the month when none is to come", async () => {
    await openTab([TICKETS[4]!]);
    expect(await dayNames()).toEqual(["Thứ Hai 12/10"]);
    expect(inForce(FILTERS.kind)).toBe("Tất cả");
  });

  it("lists the tickets of a day chosen in the row, and the month on a press again", async () => {
    await openTab();
    await days();
    expect(calendar().getAllByRole("button")).toHaveLength(31);
    expect(calendar().getByRole("button", { name: "Thứ Năm 15/10, 0 vé" })).toBeDisabled();

    const day = calendar().getByRole("button", { name: "Thứ Sáu 16/10, 2 vé, 2 chưa gửi" });
    fireEvent.click(day);

    expect(day).toHaveAttribute("aria-pressed", "true");
    expect(await days()).toEqual([["Thứ Sáu 16/10", CARDS.s6, CARDS.s6Late, "1 đã hủy"]]);
    expect(inForce(FILTERS.kind)).toBe("Tất cả");

    fireEvent.click(day);
    expect(day).toHaveAttribute("aria-pressed", "false");
    expect(await dayNames()).toEqual(ALL_DAYS);
  });

  it("shows the days in a row, each with its weekday, and arrows either side", async () => {
    await openTab();
    await days();

    const day = calendar().getByRole("button", { name: "Thứ Sáu 16/10, 2 vé, 2 chưa gửi" });
    expect(seen(day)).toBe("T6 16");
    expect(seen(calendar().getByRole("button", { name: "Thứ Năm 15/10, 0 vé" }))).toBe("T5 15");
    expect(within(panel()).getByRole("button", { name: "Tuần trước" })).toBeInTheDocument();
    expect(within(panel()).getByRole("button", { name: "Tuần sau" })).toBeInTheDocument();
  });

  it("goes to another month kept and reads its tickets, and back to this month", async () => {
    const app = await openTab();
    await days();
    const answer = app.fetch.getMockImplementation()!;
    app.fetch.mockImplementation((request) => {
      const url = new URL(request.url);
      return url.pathname === "/api/tickets" && url.searchParams.get("month") !== "2026-10"
        ? Promise.resolve(Response.json([]))
        : answer(request);
    });
    expect(picker().getByText("Tháng 10/2026")).toBeVisible();
    expect(picker().getByRole("button", { name: "Tháng sau" })).toBeDisabled();
    expect(picker().queryByRole("button", { name: "Tháng này" })).not.toBeInTheDocument();

    fireEvent.click(picker().getByRole("button", { name: "Tháng trước" }));

    expect(await within(panel()).findByText("Tháng này chưa có vé.")).toBeVisible();
    expect(picker().getByText("Tháng 09/2026")).toBeVisible();
    expect(monthsRead(app.fetch)).toEqual(["2026-10", "2026-09"]);

    fireEvent.click(picker().getByRole("button", { name: "Tháng này" }));
    expect(await filledDays()).toEqual(["Thứ Sáu 16/10", "Thứ Bảy 17/10"]);
  });

  it("goes back no further than the months kept", async () => {
    await openTab([]);
    await within(panel()).findByText("Tháng này chưa có vé.");
    for (let month = 0; month < 12; month += 1) {
      fireEvent.click(picker().getByRole("button", { name: "Tháng trước" }));
    }
    expect(picker().getByText("Tháng 10/2025")).toBeVisible();
    expect(picker().getByRole("button", { name: "Tháng trước" })).toBeDisabled();
  });

  it("keeps the month chosen while another page shows", async () => {
    const app = await openTab();
    await days();
    fireEvent.click(picker().getByRole("button", { name: "Tháng trước" }));
    fireEvent.click(screen.getByRole("link", { name: "Khách" }));

    fireEvent.click(screen.getByRole("link", { name: "Vé" }));

    expect(await within(panel()).findByText("Tháng 09/2026")).toBeVisible();
    expect(monthsRead(app.fetch).at(-1)).toBe("2026-09");
  });

  it("lists a status of the app's own in its words", async () => {
    await openTab([ticket("1000000", { status: "other", status_text: "Chờ hoàn tiền" })]);
    expect((await cardsOf("Thứ Sáu 16/10"))[0]).toContain("Chờ hoàn tiền");
  });

  it("tells a slot passed unused from one played", async () => {
    await openTab([
      ticket("1000001", { status: "used", status_text: "Đã sử dụng" }),
      ticket("1000002", { slot: "19:00 - 20:00", status: "unused", status_text: "Không sử dụng" }),
      ticket("1000003", { slot: "20:00 - 21:00", status: "unused", status_text: "Không sử dụng" }),
    ]);
    expect((await days())[0]?.slice(1)).toEqual([
      // One sport: the court alone; played, no status.
      "18:00–19:00 S6 Máy 1",
      "19:00–20:00 S6 Máy 1 Không sử dụng",
      "20:00–21:00 S6 Máy 1 Không sử dụng",
    ]);
  });

  it("lists the tickets of one customer, and those whose holder is not known", async () => {
    await openTab([...TICKETS, ticket("1000009", { slot: "06:00 - 07:00", device: 1 })]);
    await days();
    expect(choices(FILTERS.customer)).toEqual([
      "Mọi khách",
      "Anh An",
      "Chị Bình",
      "Không rõ khách",
    ]);

    choose(FILTERS.customer, "Chị Bình");
    expect(await filledDays()).toEqual(["Thứ Bảy 17/10"]);

    choose(FILTERS.customer, "Không rõ khách");
    expect(await filledDays()).toEqual(["Thứ Sáu 16/10"]);
    expect(await cardsOf("Thứ Sáu 16/10")).toEqual([
      "06:00–07:00 Tennis S6 Máy 2", // the machine read on
    ]);
  });

  it("offers no customer to choose with one alone", async () => {
    await openTab([ticket("1000002", AN)]);
    await days();
    expect(
      within(panel()).queryByRole("button", { name: / Vé của khách$/ }),
    ).not.toBeInTheDocument();
  });

  it("names the MuMu instance of a machine that has no tab any more", async () => {
    await openTab([ticket("1000002", { device: 7 })]);
    expect((await cardsOf("Thứ Sáu 16/10"))[0]).toContain("MuMu 7");
  });

  it("names the account of each hour", async () => {
    await openTab([
      ticket("1000002", AN),
      ticket("1000003", { slot: "19:00 - 20:00", ...AN, account: "Căn B" }),
    ]);
    expect(await cardsOf("Thứ Sáu 16/10")).toEqual([
      "18:00–19:00 S6 Căn A",
      "19:00–20:00 S6 Căn B",
    ]);
  });

  it("keeps the customer chosen in the address, and every customer's without one", async () => {
    const { router } = await openTab();
    await days();

    choose(FILTERS.customer, "Chị Bình");
    expect(router.state.location.search).toBe(`?${new URLSearchParams({ customer: "Chị Bình" })}`);

    choose(FILTERS.customer, "Mọi khách");
    expect(router.state.location.search).toBe("");
  });

  it("opens on the tickets of the customer in the address", async () => {
    renderApp(`${paths.tickets}?customer=${encodeURIComponent("Chị Bình")}`, {
      "GET /api/status": reply(overview()),
      "GET /api/tickets": reply(TICKETS),
    });

    expect(await filledDays()).toEqual(["Thứ Bảy 17/10"]);
    expect(inForce(FILTERS.customer)).toBe("Chị Bình");
  });

  it("lists every customer's once the one chosen has no ticket left", async () => {
    const { fetch, live } = await openTab();
    await days();
    choose(FILTERS.customer, "Chị Bình");
    const left = TICKETS.filter(({ device }) => device === 0);
    fetch.mockImplementation((request) =>
      Promise.resolve(Response.json(new URL(request.url).pathname === "/api/tickets" ? left : [])),
    );

    act(() => {
      live.current().open();
      live.current().send(step(9, { kind: "tickets_saved", category: "step", data: {} }));
    });

    await waitFor(async () => expect(await filledDays()).toEqual(["Thứ Sáu 16/10"]));
  });

  it("says when the month has no ticket yet", async () => {
    await openTab([]);
    expect(await within(panel()).findByText("Tháng này chưa có vé.")).toBeVisible();
    expect(within(panel()).queryByRole("button", { name: "Chọn nhiều" })).not.toBeInTheDocument();
  });

  it("says when no ticket is of the kind and customer chosen", async () => {
    await openTab();
    await days();
    choose(FILTERS.kind, "Đã hủy");
    choose(FILTERS.customer, "Chị Bình");

    expect(await within(panel()).findByText("Không có vé nào khớp lựa chọn.")).toBeVisible();
    expect(inForce(FILTERS.kind)).toBe("Đã hủy"); // to choose another
  });

  it("offers to try again when the tickets cannot be read", async () => {
    renderApp(paths.tickets, { "GET /api/status": reply(overview()) });
    expect(await within(panel()).findByRole("button", { name: "Thử lại" })).toBeInTheDocument();
  });

  it("reads the tickets again once a run has read them in the app", async () => {
    const { fetch, live } = await openTab();
    await days();

    act(() => {
      live.current().open();
      live
        .current()
        .send(
          step(9, { kind: "tickets_saved", category: "step", data: { tickets: 4, photos: 2 } }),
        );
    });

    await waitFor(() => expect(requestsTo(fetch, "GET /api/tickets")).toBe(2));
  });

  it("is worded in English too", async () => {
    await i18n.changeLanguage("en");
    try {
      renderApp(paths.tickets, {
        "GET /api/status": reply(overview()),
        "GET /api/tickets": reply(TICKETS),
      });
      await screen.findByRole("list", { name: "The days of the month" });
      const s6 = within(screen.getByRole("article", { name: S6 }));
      expect(s6.getByRole("button", { name: "Not sent" })).toBeInTheDocument();
      expect(s6.getByRole("button", { name: "Copy the picture" })).toBeInTheDocument();
      expect(s6.getByRole("button", { name: "More" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Select several" })).toBeInTheDocument();
      expect(screen.getByRole("group", { name: "Month" })).toHaveTextContent("10/2026");
      expect(screen.getByRole("button", { name: "Upcoming Which tickets" })).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage("vi");
    }
  });
});

describe("Ticket dialog", () => {
  it("shows the ticket's picture alone and saves it under a name that tells it", async () => {
    await openTab();
    const dialog = await openTicket(S6);
    const url = "/api/tickets/1000002/photo?seen=2026-10-14T06%3A01%3A12.000";

    expect(dialog).toHaveAccessibleName("18:00–19:00 · Tennis S6");
    expect(
      within(dialog).getByRole("img", { name: "Ảnh vé 18:00–19:00 · Tennis S6" }),
    ).toHaveAttribute("src", url);
    const save = within(dialog).getByRole("link", { name: "Lưu vé" });
    expect(save).toHaveAttribute("href", url);
    expect(save).toHaveAttribute("download", "2026-10-16 18h00-19h00 Tennis S6 1000002.png");
    expect(within(dialog).getByText("1/3")).toBeInTheDocument(); // of the tickets listed
    expect(within(dialog).getByRole("button", { name: "Đã gửi cho khách" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  describe("copy", () => {
    /** Items written to the clipboard, each by its types. */
    const write = vi.fn<(items: { parts: Record<string, Promise<Blob>> }[]) => Promise<void>>();

    beforeEach(() => {
      write.mockReset();
      vi.stubGlobal(
        "ClipboardItem",
        class {
          readonly parts: Record<string, Promise<Blob>>;
          constructor(parts: Record<string, Promise<Blob>>) {
            this.parts = parts;
          }
        },
      );
      Object.defineProperty(navigator, "clipboard", { value: { write }, configurable: true });
    });

    afterEach(() => {
      Reflect.deleteProperty(navigator, "clipboard");
      vi.unstubAllGlobals();
    });

    it("copies the picture and says so", async () => {
      await openTab(TICKETS, { "GET /api/tickets/1000002/photo": reply("a picture") });
      const dialog = await openTicket(S6);
      write.mockResolvedValue();

      fireEvent.click(within(dialog).getByRole("button", { name: "Sao chép ảnh" }));

      expect(await within(dialog).findByText("Đã sao chép ảnh, dán vào Zalo")).toBeVisible();
      const [items] = write.mock.calls[0]!;
      expect(await (await items[0]!.parts["image/png"]!).text()).toBe('"a picture"');
    });

    it("says when the picture could not be copied", async () => {
      await openTab();
      const dialog = await openTicket(S6);
      write.mockRejectedValue(new Error("denied"));
      fireEvent.click(within(dialog).getByRole("button", { name: "Sao chép ảnh" }));
      expect(
        await within(dialog).findByText("Không sao chép được ảnh, hãy dùng Lưu vé"),
      ).toBeVisible();
    });

    it("copies a ticket's picture from its card while it is to come", async () => {
      await openTab(TICKETS, { "GET /api/tickets/1000002/photo": reply("a picture") });
      await days();
      write.mockResolvedValue();

      fireEvent.click(card(S6).getByRole("button", { name: "Sao chép ảnh" }));

      expect(await card(S6).findByText("Đã sao chép ảnh, dán vào Zalo")).toBeVisible();
      const [items] = write.mock.calls[0]!;
      expect(await (await items[0]!.parts["image/png"]!).text()).toBe('"a picture"');
    });

    it("copies the pictures of the tickets ticked one after another, for Win+V", async () => {
      await openTab(TICKETS, {
        "GET /api/tickets/1000002/photo": reply("picture 2"),
        "GET /api/tickets/1000004/photo": reply("picture 4"),
      });
      await days();
      write.mockResolvedValue();
      tickAll();

      const bar = screen.getByRole("region", { name: "Vé đã chọn" });
      fireEvent.click(within(bar).getByRole("button", { name: "Sao chép ảnh (2)" }));

      expect(
        await within(bar).findByText(
          "Đã sao chép 2 ảnh · dán bằng Win+V",
          {},
          {
            timeout: 4000,
          },
        ),
      ).toBeVisible();
      const copied = await Promise.all(
        write.mock.calls.map(async ([items]) => (await items[0]!.parts["image/png"]!).text()),
      );
      // The last first, so the clipboard history lists them in the list's order.
      expect(copied).toEqual(['"picture 4"', '"picture 2"']);
    });

    it("is not offered without a picture", async () => {
      await openTab();
      const dialog = await openTicket(S6, "19:00");
      expect(
        within(dialog).queryByRole("button", { name: "Sao chép ảnh" }),
      ).not.toBeInTheDocument();
    });
  });

  it("moves through the tickets listed, with its buttons and the arrow keys", async () => {
    await openTab();
    const dialog = await openTicket(S6);
    expect(within(dialog).getByText("1/3")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Vé trước" })).toBeDisabled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Vé sau" }));
    expect(dialog).toHaveAccessibleName("19:00–20:00 · Tennis S6");

    fireEvent.keyDown(dialog, { key: "ArrowRight" }); // as listed: the next day
    expect(dialog).toHaveAccessibleName("18:00–19:00 · Pickleball S9");
    fireEvent.keyDown(dialog, { key: "ArrowRight" }); // the last one stays
    expect(within(dialog).getByText("3/3")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Vé sau" })).toBeDisabled();

    fireEvent.keyDown(dialog, { key: "ArrowLeft" });
    expect(within(dialog).getByText("2/3")).toBeInTheDocument();
  });

  it("moves through a day's tickets, its cancelled one last", async () => {
    await openTab();
    await days();
    fireEvent.click(calendar().getByRole("button", { name: /^Thứ Sáu 16\/10/ }));
    const dialog = await openTicket(S6);

    fireEvent.keyDown(dialog, { key: "ArrowRight" });
    fireEvent.keyDown(dialog, { key: "ArrowRight" });

    expect(dialog).toHaveAccessibleName("08:00–09:00 · Tennis S6");
    expect(within(dialog).getByText("3/3")).toBeInTheDocument();
  });

  it("opens a cancelled ticket from the day's fold", async () => {
    await openTab();
    await days();
    choose(FILTERS.kind, "Tất cả");
    fireEvent.click(listedDay("Thứ Sáu 16/10").getByRole("button", { name: "1 đã hủy" }));

    fireEvent.click(listedDay("Thứ Sáu 16/10").getByRole("button", { name: /^08:00–09:00/ }));

    expect(screen.getByRole("dialog")).toHaveAccessibleName("08:00–09:00 · Tennis S6");
  });

  it("says when a ticket has no picture", async () => {
    await openTab();
    const dialog = await openTicket(S6, "19:00");
    expect(within(dialog).queryByRole("img")).not.toBeInTheDocument();
    expect(within(dialog).getByText("Chưa có ảnh.")).toBeInTheDocument();
    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument(); // nothing to save
  });

  it("says when the picture does not open, for that ticket alone", async () => {
    await openTab();
    const dialog = await openTicket(S6);
    fireEvent.error(within(dialog).getByRole("img"));
    expect(within(dialog).getByText("Không mở được ảnh vé.")).toBeInTheDocument();
    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument();

    fireEvent.keyDown(dialog, { key: "ArrowRight" });
    fireEvent.keyDown(dialog, { key: "ArrowRight" });
    expect(within(dialog).getByRole("img")).toBeInTheDocument();
  });

  it("closes with its button, Escape and a press beside it, and gives the focus back", async () => {
    await openTab();
    const open = await opener(S6);
    open.focus();
    fireEvent.click(open);
    expect(screen.getByRole("dialog")).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(open).toHaveFocus());

    fireEvent.click(open);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(open);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("img"));
    expect(screen.getByRole("dialog")).toBeInTheDocument(); // a press inside keeps it
    pressBeside(screen.getByRole("dialog"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the keys working when a move takes the control pressed away", async () => {
    await openTab();
    const dialog = await openTicket(S6);
    const next = within(dialog).getByRole("button", { name: "Vé sau" });
    next.focus();
    fireEvent.click(next);
    expect(next).toHaveFocus(); // there to press again
    fireEvent.click(next); // the last ticket: disabled from here on
    expect(dialog).toHaveFocus();

    const save = within(dialog).getByRole("link", { name: "Lưu vé" });
    save.focus();
    fireEvent.keyDown(save, { key: "ArrowLeft" }); // a ticket with nothing to save
    expect(dialog).toHaveFocus();
  });
});

describe("Cancelling a ticket", () => {
  const RUNNING = {
    code: "1000002",
    machine: 0,
    started_at: "2026-10-15T09:30:00",
    running: true,
    exit_code: null,
    items: [{ key: "1000002", state: "running", reason: null }],
  };

  /** Open the 18:00 ticket of Anh An, with the cancel answering `extra`. */
  async function openWith(extra: Record<string, Reply>, tickets: Ticket[] = TICKETS) {
    const app = await openTab(tickets, extra);
    const dialog = await openTicket(S6);
    return { app, dialog };
  }

  function ended(exit_code: number): Reply {
    return reply({ ...RUNNING, running: false, exit_code });
  }

  it("cancels the ticket in the app once asked, and says when it is done", async () => {
    const { app, dialog } = await openWith({
      "POST /api/tickets/1000002/cancel": reply(RUNNING, 202),
      "GET /api/tickets/cancel": ended(0),
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "Hủy vé" }));
    const asked = within(dialog).getByRole("region", { name: "Hủy vé" });
    expect(asked.textContent).toContain(
      "Hủy vé 18:00–19:00 · Tennis S6, Thứ Sáu 16/10? Máy 1 hủy giúp, khoảng 1 phút.",
    );
    expect(requestsTo(app.fetch, "POST /api/tickets/1000002/cancel")).toBe(0);

    fireEvent.click(within(asked).getByRole("button", { name: "Có, hủy vé" }));

    expect(await within(dialog).findByText("Đang hủy… (~1 phút)")).toBeVisible();
    expect(
      await within(dialog).findByText("Đã hủy vé, hạn mức đã được hoàn.", {}, { timeout: 4000 }),
    ).toBeVisible();
    expect(requestsTo(app.fetch, "POST /api/tickets/1000002/cancel")).toBe(1);
  });

  it("says when the app no longer lets the ticket be cancelled, this close to its time", async () => {
    const { dialog } = await openWith({
      "POST /api/tickets/1000002/cancel": reply(RUNNING, 202),
      "GET /api/tickets/cancel": reply({
        ...RUNNING,
        running: false,
        exit_code: 1,
        items: [{ key: "1000002", state: "failed", reason: TOO_LATE }],
      }),
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "Hủy vé" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Có, hủy vé" }));

    expect(
      await within(dialog).findByText(
        "Đã quá giờ hủy.",
        {},
        {
          timeout: 4000,
        },
      ),
    ).toBeVisible();
  });

  it("sends nothing when the answer is no", async () => {
    const { app, dialog } = await openWith({ "GET /api/tickets/cancel": reply({}) });

    fireEvent.click(within(dialog).getByRole("button", { name: "Hủy vé" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Không" }));

    expect(within(dialog).queryByRole("region", { name: "Hủy vé" })).not.toBeInTheDocument();
    expect(requestsTo(app.fetch, "POST /api/tickets/1000002/cancel")).toBe(0);
  });

  it("says why when the backend refuses it", async () => {
    const { dialog } = await openWith({
      "POST /api/tickets/1000002/cancel": reply(
        { error: "lock_held", detail: "Another run is in progress" },
        409,
      ),
      "GET /api/tickets/cancel": reply({}),
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "Hủy vé" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Có, hủy vé" }));

    expect(
      await within(dialog).findByText("Đang có một lượt chạy khác. Hãy chờ nó xong rồi thử lại."),
    ).toBeVisible();
  });

  it("says why when the app did not cancel it", async () => {
    const { dialog } = await openWith({
      "POST /api/tickets/1000002/cancel": reply(RUNNING, 202),
      "GET /api/tickets/cancel": ended(5),
    });

    fireEvent.click(within(dialog).getByRole("button", { name: "Hủy vé" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Có, hủy vé" }));

    expect(
      await within(dialog).findByText(
        "Máy này đang có một lượt chạy khác. Hãy thử lại sau.",
        {},
        { timeout: 4000 },
      ),
    ).toBeVisible();
  });

  it("cancels nothing in the time before the morning booking, and says why", async () => {
    vi.setSystemTime(new Date(2026, 9, 15, 5, 20)); // half an hour before the 05:50 wake time
    const { dialog } = await openWith({ "GET /api/tickets/cancel": reply({}) });

    const why = "Tạm khóa từ 05:20 đến 06:05: lượt đặt sân buổi sáng dùng máy";
    expect(await screen.findByText(why)).toBeInTheDocument(); // on the page, under the dialog
    const button = within(dialog).getByRole("button", { name: "Hủy vé" });
    expect(button).toBeDisabled();
    expect(button.parentElement).toHaveAttribute("title", why);
  });

  it("offers no cancel for a slot begun already", async () => {
    await openTab([ticket("1000006", { play_date: "2026-10-15", slot: "08:00 - 09:00" })], {
      "GET /api/tickets/cancel": reply({}),
    });
    const dialog = await openTicket("08:00–09:00 · Tennis S6");

    expect(within(dialog).queryByRole("button", { name: "Hủy vé" })).not.toBeInTheDocument();
  });
});

describe("Tickets sent to their customers", () => {
  it("keeps the tickets not sent yet, and those of one sport", async () => {
    await openTab([
      ticket("1000002", { sent_at: "2026-10-15T07:00:00", ...AN }),
      ticket("1000004", {
        slot: "17:00 - 18:00",
        sport: "pickleball",
        court: "S9 - Sân Pickleball",
      }),
    ]);
    await days();

    choose(FILTERS.kind, "Chưa gửi");
    expect((await days()).flat().join(" ")).not.toContain("18:00–19:00");

    choose(FILTERS.kind, "Tất cả");
    choose(FILTERS.sport, "Tennis");
    expect((await days()).flat().join(" ")).not.toContain("Pickleball");
  });

  it("says on each ticket to come whether it went to its customer", async () => {
    await openTab([
      ticket("1000002", AN),
      ticket("1000003", { slot: "19:00 - 20:00", sent_at: "x", ...AN }),
      ticket("1000005", { play_date: "2026-10-17", sent_at: "x", ...AN }),
      ticket("1000000", { play_date: "2026-10-12", sent_at: "x", ...AN }),
    ]);
    await days();
    choose(FILTERS.kind, "Tất cả");

    const friday = (name: string) =>
      within(listedDay("Thứ Sáu 16/10").getByRole("article", { name }));
    expect(friday(S6).getByRole("button", { name: "Chưa gửi" })).toBeVisible();
    expect(friday(S6_LATE).getByRole("button", { name: "Đã gửi" })).toBeVisible();
    expect(listedDay("Thứ Bảy 17/10").getByRole("button", { name: "Đã gửi" })).toBeVisible();
    // Played, it is neither: nothing is left to do.
    expect(listedDay("Thứ Hai 12/10").queryByRole("button", { name: /gửi$/ })).toBeNull();
  });

  it("marks a ticket not sent yet sent, with one press", async () => {
    const app = await openTab(
      [ticket("1000002", AN), ticket("1000003", { slot: "19:00 - 20:00", sent_at: "x", ...AN })],
      { "PUT /api/tickets/1000002/sent": { status: 204, body: null } },
    );
    await days();

    fireEvent.click(card(S6).getByRole("button", { name: "Chưa gửi" }));

    await waitFor(() => expect(requestsTo(app.fetch, "PUT /api/tickets/1000002/sent")).toBe(1));
    expect(requestsTo(app.fetch, "PUT /api/tickets/1000003/sent")).toBe(0);
    expect(await bodies(app.fetch, "PUT")).toEqual([{ sent: true }]);
  });

  it("marks a ticket sent as not sent, with another press", async () => {
    const app = await openTab(
      [
        ticket("1000002", { sent_at: "x", ...AN }),
        ticket("1000003", { slot: "19:00 - 20:00", sent_at: "x", ...AN }),
      ],
      {
        "PUT /api/tickets/1000002/sent": { status: 204, body: null },
        "PUT /api/tickets/1000003/sent": { status: 204, body: null },
      },
    );
    await days();

    fireEvent.click(card(S6).getByRole("button", { name: "Đã gửi" }));

    await waitFor(() => expect(requestsTo(app.fetch, "PUT /api/tickets/1000002/sent")).toBe(1));
    expect(requestsTo(app.fetch, "PUT /api/tickets/1000003/sent")).toBe(0);
    expect(await bodies(app.fetch, "PUT")).toEqual([{ sent: false }]);
  });

  it("marks a ticket sent from its picture", async () => {
    const app = await openTab(TICKETS, {
      "PUT /api/tickets/1000002/sent": { status: 204, body: null },
    });
    const dialog = await openTicket(S6);

    const mark = within(dialog).getByRole("button", { name: "Đã gửi cho khách" });
    expect(mark).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(mark);

    await waitFor(() => expect(requestsTo(app.fetch, "PUT /api/tickets/1000002/sent")).toBe(1));
  });
});

describe("A ticket's menu", () => {
  it("lists what else a ticket takes, its cancel last", async () => {
    await openTab();
    await days();

    const menu = menuOf(S6);

    expect(menu.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Lưu ảnh",
      "Sao chép thông tin",
      "Hủy 1 vé",
    ]);
    // Its picture, under a name that tells it.
    const save = menu.getByRole("menuitem", { name: "Lưu ảnh" });
    expect(save).toHaveAttribute(
      "href",
      "/api/tickets/1000002/photo?seen=2026-10-14T06%3A01%3A12.000",
    );
    expect(save).toHaveAttribute("download", "2026-10-16 18h00-19h00 Tennis S6 1000002.png");
  });

  it("copies a ticket's details, to paste where they are sent", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    try {
      await openTab();
      await days();

      fireEvent.click(menuOf(S6).getByRole("menuitem", { name: "Sao chép thông tin" }));

      expect(await card(S6).findByText("Đã sao chép 1 vé, dán vào Zalo")).toBeVisible();
      expect(writeText).toHaveBeenCalledWith(
        ["Anh An", "Thứ Sáu 16/10 · 18:00–19:00 · Tennis S6 · Mã 1000002"].join("\n"),
      );
    } finally {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("cancels a ticket to come once asked", async () => {
    const app = await openTab(TICKETS, {
      "POST /api/tickets/cancel": reply(cancels([["1000002", "running"]]), 202),
      "GET /api/tickets/cancel": reply(cancels([["1000002", "done"]], 0)),
    });
    await days();

    fireEvent.click(menuOf(S6).getByRole("menuitem", { name: "Hủy 1 vé" }));
    const dialog = screen.getByRole("alertdialog", { name: "Hủy 1 vé" });
    expect(requestsTo(app.fetch, "POST /api/tickets/cancel")).toBe(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Có, hủy 1 vé" }));

    await waitFor(() => expect(requestsTo(app.fetch, "POST /api/tickets/cancel")).toBe(1));
    expect(await bodies(app.fetch, "POST")).toEqual([{ codes: ["1000002"] }]);
  });

  it("holds the copy of a played ticket's picture, and no cancel", async () => {
    await openTab([TICKETS[4]!]);
    await days();
    const played = "18:00–19:00 · Tennis S6";

    expect(card(played).queryByRole("button", { name: /ảnh$/ })).toBeNull();
    expect(
      menuOf(played)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Sao chép ảnh", "Lưu ảnh", "Sao chép thông tin"]);
  });
});

describe("Tickets of a customer", () => {
  const CUSTOMERS = [
    customer("a1", { name: "Anh An", accounts: [account("b1", { label: "Căn A", device: 0 })] }),
    customer("a2", { name: "Chị Bình", accounts: [account("b3", { label: "Căn C" })] }),
  ];
  const LISTED = [
    ticket("1000002", { ...AN, account_id: "b1" }),
    ticket("1000004", { play_date: "2026-10-17", ...BINH, account: "Căn C", account_id: "b3" }),
  ];

  it("shows the tickets of the customer the address names", async () => {
    renderApp(`${paths.tickets}?customer=${encodeURIComponent("Chị Bình")}`, {
      "GET /api/status": reply(overview()),
      "GET /api/settings": reply(settings()),
      "GET /api/customers": reply(CUSTOMERS),
      "GET /api/tickets": reply(LISTED),
    });

    expect(await filledDays()).toEqual(["Thứ Bảy 17/10"]);
  });
});

describe("Selecting several tickets", () => {
  const BOXES = { s6: `Chọn ${S6}`, s9: `Chọn ${S9}` };

  function tick(name: string, shiftKey = false) {
    fireEvent.click(within(panel()).getByRole("checkbox", { name }), { shiftKey });
  }

  function boxes() {
    return within(panel()).queryAllByRole("checkbox");
  }

  function chosen() {
    const bar = screen.queryByRole("region", { name: "Vé đã chọn" });
    return bar === null ? null : within(bar).getByText(/^\d+ vé · \d+ khách$/).textContent;
  }

  function actions() {
    return screen.getByRole("region", { name: "Vé đã chọn" });
  }

  it("puts a box on each ticket once asked, and takes them away again", async () => {
    await openTab();
    await days();
    const many = within(panel()).getByRole("button", { name: "Chọn nhiều" });
    expect(many).toHaveAttribute("aria-pressed", "false");
    expect(boxes()).toEqual([]);

    fireEvent.click(many);

    expect(many).toHaveAttribute("aria-pressed", "true");
    expect(boxes()).toHaveLength(4); // and "Chọn tất cả"
    expect(within(panel()).getByRole("checkbox", { name: "Chọn tất cả" })).not.toBeChecked();
    expect(within(panel()).getByRole("checkbox", { name: BOXES.s6 })).not.toBeChecked();

    fireEvent.click(many);
    expect(boxes()).toEqual([]);
  });

  it("ticks a ticket, a range with Shift, all listed, and ends with Escape", async () => {
    await openTab();
    await days();
    selectMany();
    expect(chosen()).toBeNull();

    tick(BOXES.s6);
    expect(chosen()).toBe("1 vé · 1 khách");
    tick(BOXES.s9, true); // every ticket from the one ticked last
    expect(chosen()).toBe("3 vé · 2 khách");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(chosen()).toBeNull();
    expect(boxes()).toEqual([]);

    tickAll();
    expect(chosen()).toBe("3 vé · 2 khách");
    tickAll(); // all unticked, their boxes still there
    expect(chosen()).toBeNull();
    expect(boxes()).toHaveLength(4);

    tickAll();
    fireEvent.click(within(actions()).getByRole("button", { name: "Bỏ chọn" }));
    expect(chosen()).toBeNull();
    expect(boxes()).toEqual([]);

    fireEvent.click(calendar().getByRole("button", { name: /^Thứ Sáu 16\/10/ }));
    tickAll();
    expect(chosen()).toBe("2 vé · 1 khách"); // not the day's cancelled one
  });

  it("copies the tickets' details by customer, or their codes alone", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    try {
      await openTab();
      await days();
      tickAll();

      fireEvent.click(within(actions()).getByRole("button", { name: "Sao chép thông tin" }));
      expect(await within(actions()).findByText("Đã sao chép 3 vé, dán vào Zalo")).toBeVisible();
      fireEvent.click(within(actions()).getByRole("button", { name: "Sao chép mã" }));

      expect(writeText.mock.calls).toEqual([
        [
          [
            "Anh An",
            "Thứ Sáu 16/10 · 18:00–19:00 · Tennis S6 · Mã 1000002",
            "Thứ Sáu 16/10 · 19:00–20:00 · Tennis S6 · Mã 1000003",
            "",
            "Chị Bình",
            "Thứ Bảy 17/10 · 18:00–19:00 · Pickleball S9 · Mã 1000004",
          ].join("\n"),
        ],
        ["1000002\n1000003\n1000004"],
      ]);
    } finally {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("saves the pictures in one zip and marks the tickets sent", async () => {
    const app = await openTab(TICKETS, {
      "PUT /api/tickets/1000002/sent": { status: 204, body: null },
      "PUT /api/tickets/1000003/sent": { status: 204, body: null },
      "PUT /api/tickets/1000004/sent": { status: 204, body: null },
    });
    await days();
    tickAll();

    // The tickets that have a picture.
    expect(within(actions()).getByRole("link", { name: "Tải ảnh (2)" })).toHaveAttribute(
      "href",
      "/api/tickets/photos?code=1000002&code=1000004",
    );
    fireEvent.click(within(actions()).getByRole("button", { name: "Đã gửi (3)" }));

    await waitFor(() => expect(requestsTo(app.fetch, "GET /api/tickets")).toBeGreaterThan(1));
    for (const code of ["1000002", "1000003", "1000004"]) {
      expect(requestsTo(app.fetch, `PUT /api/tickets/${code}/sent`)).toBe(1);
    }
  });

  it("marks the tickets sent as not sent, once all are", async () => {
    const app = await openTab(
      [
        ticket("1000002", { sent_at: "x", ...AN }),
        ticket("1000003", { slot: "19:00 - 20:00", sent_at: "x", ...AN }),
      ],
      {
        "PUT /api/tickets/1000002/sent": { status: 204, body: null },
        "PUT /api/tickets/1000003/sent": { status: 204, body: null },
      },
    );
    await days();
    tickAll();

    fireEvent.click(within(actions()).getByRole("button", { name: "Bỏ đã gửi (2)" }));

    await waitFor(() => expect(requestsTo(app.fetch, "PUT /api/tickets/1000003/sent")).toBe(1));
    expect(await bodies(app.fetch, "PUT")).toEqual([{ sent: false }, { sent: false }]);
  });

  it("cancels the tickets to come on machine 1 once asked, each told, the failed again", async () => {
    const app = await openTab(TICKETS, {
      "POST /api/tickets/cancel": reply(
        cancels([
          ["1000002", "running"],
          ["1000003", "waiting"],
          ["1000004", "waiting"],
        ]),
        202,
      ),
      "GET /api/tickets/cancel": reply(
        cancels(
          [
            ["1000002", "done"],
            ["1000003", "done"],
            ["1000004", "failed", "Ticket 1000004 still reads 'Đã đăng ký'"],
          ],
          1,
        ),
      ),
    });
    await days();
    choose(FILTERS.kind, "Tất cả");
    tickAll();
    expect(chosen()).toBe("4 vé · 3 khách");

    // The one played is left out.
    fireEvent.click(within(actions()).getByRole("button", { name: "Hủy 3 vé" }));
    const dialog = screen.getByRole("alertdialog", { name: "Hủy 3 vé" });
    expect(dialog.textContent).toContain("Máy 1 hủy lần lượt, khoảng 1 phút mỗi vé.");
    expect(dialog.textContent).toContain("Vé đã hủy thì không lấy lại được.");
    expect(requestsTo(app.fetch, "POST /api/tickets/cancel")).toBe(0);

    fireEvent.click(within(dialog).getByRole("button", { name: "Có, hủy 3 vé" }));

    expect(await within(dialog).findByText("Đã xong 0/3 vé")).toBeVisible();
    expect(
      await within(dialog).findByText(
        "Xong: 2 vé đã hủy, 1 vé chưa hủy được",
        {},
        { timeout: 4000 },
      ),
    ).toBeVisible();
    expect(within(dialog).getByText("Chưa hủy được")).toHaveAttribute(
      "title",
      "Ticket 1000004 still reads 'Đã đăng ký'",
    );

    fireEvent.click(within(dialog).getByRole("button", { name: "Hủy lại 1 vé lỗi" }));
    await waitFor(() => expect(requestsTo(app.fetch, "POST /api/tickets/cancel")).toBe(2));
    expect(await bodies(app.fetch, "POST")).toEqual([
      { codes: ["1000002", "1000003", "1000004"] },
      { codes: ["1000004"] },
    ]);
  });

  it("offers no cancel again of a ticket too late to cancel", async () => {
    const app = await openTab(TICKETS, {
      "POST /api/tickets/cancel": reply(cancels([["1000002", "running"]]), 202),
      "GET /api/tickets/cancel": reply(
        cancels(
          [
            ["1000002", "failed", TOO_LATE],
            ["1000003", "failed", "Ticket 1000003 still reads 'Đã đăng ký'"],
          ],
          1,
        ),
      ),
    });
    await days();
    tickAll();
    fireEvent.click(within(actions()).getByRole("button", { name: "Hủy 3 vé" }));
    const dialog = screen.getByRole("alertdialog", { name: "Hủy 3 vé" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Có, hủy 3 vé" }));

    expect(await within(dialog).findByText("Quá giờ hủy", {}, { timeout: 4000 })).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "Hủy lại 1 vé lỗi" }));
    await waitFor(() => expect(requestsTo(app.fetch, "POST /api/tickets/cancel")).toBe(2));
    expect((await bodies(app.fetch, "POST")).at(-1)).toEqual({ codes: ["1000003"] });
  });

  it("cancels nothing together that different machines hold", async () => {
    await openTab([
      ticket("1000002", AN),
      ticket("1000004", { ...BINH, slot: "19:00 - 20:00", machine: 2 }),
    ]);
    await days();
    tickAll();

    fireEvent.click(within(actions()).getByRole("button", { name: "Hủy 2 vé" }));
    const dialog = screen.getByRole("alertdialog", { name: "Hủy 2 vé" });

    expect(dialog.textContent).toContain("Vé của nhiều máy: hủy từng vé.");
    expect(within(dialog).getByRole("button", { name: "Có, hủy 2 vé" })).toBeDisabled();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(chosen()).toBe("2 vé · 2 khách"); // the selection stays
  });
});

describe("Tickets accessibility", () => {
  it("breaks no rule, with a day chosen, its cancelled ones listed and all ticked", async () => {
    await openTab();
    await days();
    await expectNoAxeViolations();

    fireEvent.click(calendar().getByRole("button", { name: /^Thứ Sáu 16\/10/ }));
    fireEvent.click(listedDay("Thứ Sáu 16/10").getByRole("button", { name: "1 đã hủy" }));
    tickAll();
    await expectNoAxeViolations();
  });
});
