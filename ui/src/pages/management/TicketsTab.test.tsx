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

/** Two customers' tickets around 15/10, with made-up codes. */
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

/** Open the tickets section with `tickets`. */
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

/** The words of `element` as they show, without those for screen readers alone. */
function seen(element: Element): string {
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll(".sr-only").forEach((hidden) => hidden.remove());
  return copy.textContent ?? "";
}

/** Each day listed, then each account's card: its head, then the text of each of its tickets. */
async function days() {
  await within(panel()).findAllByRole("region");
  return within(panel())
    .queryAllByRole("region")
    .map((day) => [
      within(day).getByRole("heading").textContent,
      ...within(day)
        .getAllByRole("article")
        .map((card) =>
          [
            card.firstElementChild?.textContent,
            ...within(card).getAllByRole("listitem").map(seen),
          ].join(" | "),
        ),
    ]);
}

async function openTicket(name: RegExp) {
  fireEvent.click(await within(panel()).findByRole("button", { name }));
  return screen.getByRole("dialog");
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 15, 9, 30));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Tickets list", () => {
  it("lists every customer's tickets by day and account, the cancelled ones last", async () => {
    await openTab();

    expect(await days()).toEqual([
      [
        "Thứ Sáu 16/10Ngày mai2 vé · 2 chưa gửi · 1 đã hủy",
        // Each ticket's status as the app showed it, the customer named as several are; a
        // cancelled ticket can be taken off the list.
        "Căn AAnh An | 18:00–19:00 Tennis S6 Đã đăng ký | 19:00–20:00 Tennis S6 Đang xử lý" +
          " | 08:00–09:00 Tennis S6 Đã hủyXóa",
      ],
      [
        "Thứ Bảy 17/101 vé · 1 chưa gửi",
        "0900000044Chị Bình | 18:00–19:00 Pickleball S9 Đã đăng ký",
      ],
    ]);
  });

  it("leaves out the tickets whose day of play is over, today's kept", async () => {
    await openTab([
      ticket("1000006", { play_date: "2026-10-15", slot: "06:00 - 07:00" }),
      ticket("1000005", { play_date: "2026-10-14" }),
    ]);
    expect((await days()).map(([day]) => day)).toEqual(["Thứ Năm 15/10Hôm nay1 vé · 1 chưa gửi"]);
  });

  it("takes a cancelled ticket off the list, and reads the list again", async () => {
    const app = await openTab(TICKETS, {
      "DELETE /api/tickets/1000001": { status: 204, body: null },
    });
    await days();

    fireEvent.click(
      within(panel()).getByRole("button", { name: "Xóa khỏi danh sách: 08:00–09:00 · Tennis S6" }),
    );

    await waitFor(() => expect(requestsTo(app.fetch, "DELETE /api/tickets/1000001")).toBe(1));
    await waitFor(() => expect(requestsTo(app.fetch, "GET /api/tickets")).toBe(2));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("lists a status of the app's own in its words", async () => {
    await openTab([ticket("1000000", { status: "other", status_text: "Chờ hoàn tiền" })]);
    expect((await days())[0]?.[1]).toContain("Chờ hoàn tiền");
  });

  it("tells a ticket played from one whose slot passed unused", async () => {
    await openTab([
      ticket("1000001", { status: "used", status_text: "Đã sử dụng" }),
      ticket("1000002", { slot: "19:00 - 20:00", status: "unused", status_text: "Không sử dụng" }),
    ]);
    expect((await days())[0]?.[1]).toContain(
      "18:00–19:00 Tennis S6 Đã sử dụng | 19:00–20:00 Tennis S6 Không sử dụng",
    );
  });

  it("lists the tickets of one customer, and those whose holder is not known", async () => {
    await openTab([...TICKETS, ticket("1000009", { slot: "06:00 - 07:00", device: 1 })]);
    await days();
    const customers = within(within(panel()).getByRole("grid", { name: "Vé của khách" }));
    expect(customers.getAllByRole("row").map((chip) => chip.textContent)).toEqual([
      "Mọi khách",
      "Anh An",
      "Chị Bình",
      "Không rõ khách",
    ]);

    fireEvent.click(customers.getByRole("row", { name: "Chị Bình" }));
    expect((await days()).map(([day]) => day)).toEqual(["Thứ Bảy 17/101 vé · 1 chưa gửi"]);

    fireEvent.click(customers.getByRole("row", { name: "Không rõ khách" }));
    expect((await days()).map((day) => day.slice(1))).toEqual([
      ["Máy 2 | 06:00–07:00 Tennis S6 Đã đăng ký"], // the machine it was read on
    ]);
  });

  it("offers no customer to choose with one alone", async () => {
    await openTab([ticket("1000002", AN)]);
    await days();
    expect(within(panel()).queryByRole("grid", { name: "Vé của khách" })).not.toBeInTheDocument();
  });

  it("names the MuMu instance of a machine that has no tab any more", async () => {
    await openTab([ticket("1000002", { device: 7 })]);
    expect((await days())[0]?.[1]).toContain("MuMu 7");
  });

  it("keeps the customer chosen while another section shows", async () => {
    await openTab();
    await days();
    fireEvent.click(within(panel()).getByRole("row", { name: "Chị Bình" }));
    fireEvent.click(screen.getByRole("link", { name: "Khách hàng" }));

    fireEvent.click(screen.getByRole("link", { name: "Vé" }));

    expect((await days()).map(([day]) => day)).toEqual(["Thứ Bảy 17/101 vé · 1 chưa gửi"]);
  });

  it("lists every customer's once the one chosen has no ticket left", async () => {
    const { fetch, live } = await openTab();
    await days();
    fireEvent.click(within(panel()).getByRole("row", { name: "Chị Bình" }));
    const left = TICKETS.filter(({ device }) => device === 0);
    fetch.mockImplementation((input) =>
      Promise.resolve(
        input instanceof Request && input.url.endsWith("/api/tickets")
          ? Response.json(left)
          : Response.json([]),
      ),
    );

    act(() => {
      live.current().open();
      live.current().send(step(9, { kind: "tickets_saved", category: "step", data: {} }));
    });

    await waitFor(async () =>
      expect((await days()).map(([day]) => day)).toEqual([
        "Thứ Sáu 16/10Ngày mai2 vé · 2 chưa gửi · 1 đã hủy",
      ]),
    );
  });

  it.each([
    ["there is none", []],
    ["all are over", [TICKETS[4]!]],
  ])("says when there is nothing to list: %s", async (_, tickets) => {
    await openTab(tickets);
    expect(await within(panel()).findByText("Chưa có vé nào.")).toBeInTheDocument();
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
    renderApp(paths.tickets, {
      "GET /api/status": reply(overview()),
      "GET /api/tickets": reply(TICKETS),
    });
    expect(
      await screen.findByRole("button", {
        name: "18:00–19:00 Tennis S6 Registered, not sent",
      }),
    ).toBeInTheDocument();
    await i18n.changeLanguage("vi");
  });
});

describe("Ticket dialog", () => {
  it("shows the ticket's picture alone and saves it under a name that tells it", async () => {
    await openTab();
    const dialog = await openTicket(/^18:00–19:00 Tennis/);
    const url = "/api/tickets/1000002/photo?seen=2026-10-14T06%3A01%3A12.000";

    expect(dialog).toHaveAccessibleName("18:00–19:00 · Tennis S6");
    expect(
      within(dialog).getByRole("img", { name: "Ảnh vé 18:00–19:00 · Tennis S6" }),
    ).toHaveAttribute("src", url);
    const save = within(dialog).getByRole("link", { name: "Lưu vé" });
    expect(save).toHaveAttribute("href", url);
    expect(save).toHaveAttribute("download", "2026-10-16 18h00-19h00 Tennis S6 1000002.png");
    expect(within(dialog).getByText("1/4")).toBeInTheDocument();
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
      const dialog = await openTicket(/^18:00–19:00 Tennis/);
      write.mockResolvedValue();

      fireEvent.click(within(dialog).getByRole("button", { name: "Copy ảnh" }));

      expect(await within(dialog).findByText("Đã copy ảnh, dán vào Zalo")).toBeVisible();
      const [items] = write.mock.calls[0]!;
      expect(await (await items[0]!.parts["image/png"]!).text()).toBe('"a picture"');
    });

    it("says when the picture could not be copied", async () => {
      await openTab();
      const dialog = await openTicket(/^18:00–19:00 Tennis/);
      write.mockRejectedValue(new Error("denied"));
      fireEvent.click(within(dialog).getByRole("button", { name: "Copy ảnh" }));
      expect(await within(dialog).findByText("Không copy được ảnh, hãy dùng Lưu vé")).toBeVisible();
    });

    it("copies the pictures of the tickets ticked one after another, for Win+V", async () => {
      await openTab(TICKETS, {
        "GET /api/tickets/1000002/photo": reply("picture 2"),
        "GET /api/tickets/1000004/photo": reply("picture 4"),
      });
      await days();
      write.mockResolvedValue();
      fireEvent.click(within(panel()).getByRole("checkbox", { name: "Chọn tất cả" }));

      const bar = screen.getByRole("region", { name: "Vé đã chọn" });
      fireEvent.click(within(bar).getByRole("button", { name: "Copy ảnh (2)" }));

      expect(
        await within(bar).findByText(
          /^Đã copy 2 ảnh\. Trong Zalo bấm Win\+V/,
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
      const dialog = await openTicket(/^19:00–20:00 Tennis/);
      expect(within(dialog).queryByRole("button", { name: "Copy ảnh" })).not.toBeInTheDocument();
    });
  });

  it("moves through the tickets listed, with its buttons and the arrow keys", async () => {
    await openTab();
    const dialog = await openTicket(/^18:00–19:00 Tennis/);
    expect(within(dialog).getByText("1/4")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Vé trước" })).toBeDisabled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Vé sau" }));
    expect(dialog).toHaveAccessibleName("19:00–20:00 · Tennis S6");

    fireEvent.keyDown(dialog, { key: "ArrowRight" }); // as listed: the cancelled one, then the next day
    expect(dialog).toHaveAccessibleName("08:00–09:00 · Tennis S6");
    fireEvent.keyDown(dialog, { key: "ArrowRight" });
    expect(dialog).toHaveAccessibleName("18:00–19:00 · Pickleball S9");
    fireEvent.keyDown(dialog, { key: "ArrowRight" }); // the last one stays
    expect(within(dialog).getByText("4/4")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Vé sau" })).toBeDisabled();

    fireEvent.keyDown(dialog, { key: "ArrowLeft" });
    expect(within(dialog).getByText("3/4")).toBeInTheDocument();
  });

  it("says when a ticket has no picture", async () => {
    await openTab();
    const dialog = await openTicket(/^19:00–20:00 Tennis/);
    expect(within(dialog).queryByRole("img")).not.toBeInTheDocument();
    expect(within(dialog).getByText(/^Vé này chưa có ảnh\./)).toBeInTheDocument();
    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument(); // nothing to save
  });

  it("says when the picture does not open, for that ticket alone", async () => {
    await openTab();
    const dialog = await openTicket(/^18:00–19:00 Tennis/);
    fireEvent.error(within(dialog).getByRole("img"));
    expect(within(dialog).getByText("Không mở được ảnh vé.")).toBeInTheDocument();
    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument();

    fireEvent.keyDown(dialog, { key: "ArrowRight" });
    fireEvent.keyDown(dialog, { key: "ArrowRight" });
    fireEvent.keyDown(dialog, { key: "ArrowRight" });
    expect(within(dialog).getByRole("img")).toBeInTheDocument();
  });

  it("closes with its button, Escape and a press beside it, and gives the focus back", async () => {
    await openTab();
    const row = await within(panel()).findByRole("button", { name: /^18:00–19:00 Tennis/ });
    row.focus();
    fireEvent.click(row);
    expect(screen.getByRole("dialog")).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(row).toHaveFocus());

    fireEvent.click(row);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(row);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("img"));
    expect(screen.getByRole("dialog")).toBeInTheDocument(); // a press inside keeps it
    pressBeside(screen.getByRole("dialog"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the keys working when a move takes the control pressed away", async () => {
    await openTab();
    const dialog = await openTicket(/^18:00–19:00 Tennis/);
    const next = within(dialog).getByRole("button", { name: "Vé sau" });
    next.focus();
    fireEvent.click(next);
    expect(next).toHaveFocus(); // there to press again
    fireEvent.click(next);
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
    const dialog = await openTicket(/^18:00–19:00 Tennis/);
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
      "Hủy vé 18:00–19:00 · Tennis S6, Thứ Sáu 16/10? App Vinhomes trên Máy 1 sẽ đăng nhập tài khoản của vé",
    );
    expect(requestsTo(app.fetch, "POST /api/tickets/1000002/cancel")).toBe(0);

    fireEvent.click(within(asked).getByRole("button", { name: "Có, hủy vé" }));

    expect(await within(dialog).findByText(/^Đang hủy vé trong app Vinhomes/)).toBeVisible();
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
        /^Đã quá giờ hủy: app Vinhomes không còn cho hủy vé này/,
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

  it("offers no cancel for a slot begun already", async () => {
    await openTab([ticket("1000006", { play_date: "2026-10-15", slot: "08:00 - 09:00" })], {
      "GET /api/tickets/cancel": reply({}),
    });
    const dialog = await openTicket(/^08:00–09:00 Tennis/);

    expect(within(dialog).queryByRole("button", { name: "Hủy vé" })).not.toBeInTheDocument();
  });
});

describe("Tickets views", () => {
  it("shows the week as a grid of days and slots, the tickets not sent marked", async () => {
    await openTab([
      ticket("1000002", { slot: "18:00 - 19:00", sent_at: "2026-10-15T07:00:00", ...AN }),
      ticket("1000004", { play_date: "2026-10-17", slot: "17:00 - 18:00", ...BINH }),
    ]);
    fireEvent.click(await within(panel()).findByRole("radio", { name: "Tuần" }));

    const grid = within(panel()).getByRole("table");
    const head = within(grid)
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent);
    expect(head.slice(1, 4)).toEqual(["T5 15/10", "T6 16/10", "T7 17/10"]);
    const rows = within(grid).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getByRole("rowheader").textContent)).toEqual([
      "17:00–18:00",
      "18:00–19:00",
    ]);
    expect(within(grid).getByRole("button", { name: /Chị Bình/ })).toHaveAttribute(
      "title",
      "chưa gửi",
    );

    fireEvent.click(within(grid).getByRole("button", { name: /Anh An/ }));
    expect(screen.getByRole("dialog")).toHaveAccessibleName("18:00–19:00 · Tennis S6");
  });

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

    fireEvent.click(within(panel()).getByRole("row", { name: "Chưa gửi khách" }));
    expect((await days()).flat().join(" ")).not.toContain("18:00–19:00");

    fireEvent.click(within(panel()).getByRole("row", { name: "Chưa gửi khách" }));
    fireEvent.click(within(panel()).getByRole("row", { name: "Tennis" }));
    expect((await days()).flat().join(" ")).not.toContain("Pickleball");
  });

  it("tells the tickets still to send, marked sent from their picture alone", async () => {
    await openTab([
      ticket("1000002", AN),
      ticket("1000003", { slot: "19:00 - 20:00", sent_at: "x", ...AN }),
    ]);
    await days();

    const list = within(panel());
    // The words "chưa gửi" are there for screen readers; the amber edge shows it.
    expect(
      list.getByRole("button", { name: "18:00–19:00 Tennis S6 Đã đăng ký, chưa gửi" }),
    ).toBeVisible();
    expect(list.getByRole("button", { name: "19:00–20:00 Tennis S6 Đã đăng ký" })).toBeVisible();
  });

  it("marks a ticket sent from its picture", async () => {
    const app = await openTab(TICKETS, {
      "PUT /api/tickets/1000002/sent": { status: 204, body: null },
    });
    const dialog = await openTicket(/^18:00–19:00 Tennis/);

    const mark = within(dialog).getByRole("button", { name: "Đã gửi cho khách" });
    expect(mark).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(mark);

    await waitFor(() => expect(requestsTo(app.fetch, "PUT /api/tickets/1000002/sent")).toBe(1));
  });
});

describe("Tickets from the quota", () => {
  const read = (used: number) => ({
    utility: "Sân Tennis",
    sport: "tennis",
    month: "2026-10",
    used,
    month_limit: 8,
    pending: null,
    read_at: "2026-10-15T06:03:10.000",
  });
  const CUSTOMERS = [
    customer("a1", {
      name: "Anh An",
      accounts: [account("b1", { label: "Căn A", device: 0, quota: [read(7)] })],
    }),
    customer("a2", {
      name: "Chị Bình",
      accounts: [account("b3", { label: "Căn C", device: null, quota: [read(8)] })],
    }),
  ];
  const LISTED = [
    ticket("1000002", { ...AN, account_id: "b1" }),
    ticket("1000004", { play_date: "2026-10-17", ...BINH, account: "Căn C", account_id: "b3" }),
  ];

  it("leads from a customer's quota to their tickets", async () => {
    renderApp(`${paths.quota}?customer=a2`, {
      "GET /api/status": reply(overview()),
      "GET /api/settings": reply(settings()),
      "GET /api/customers": reply(CUSTOMERS),
      "GET /api/tickets": reply(LISTED),
    });

    fireEvent.click(await screen.findByRole("link", { name: "Xem vé" }));

    expect((await days()).map(([day]) => day)).toEqual(["Thứ Bảy 17/101 vé · 1 chưa gửi"]);
  });
});

describe("Selecting several tickets", () => {
  const ROWS = {
    first: "Chọn 18:00–19:00 · Tennis S6",
    second: "Chọn 19:00–20:00 · Tennis S6",
    cancelled: "Chọn 08:00–09:00 · Tennis S6",
    last: "Chọn 18:00–19:00 · Pickleball S9",
  };

  function tick(name: string, shiftKey = false) {
    fireEvent.click(within(panel()).getByRole("checkbox", { name }), { shiftKey });
  }

  function chosen() {
    const bar = screen.queryByRole("region", { name: "Vé đã chọn" });
    return bar === null ? null : within(bar).getByText(/^Đã chọn/).textContent;
  }

  function actions() {
    return screen.getByRole("region", { name: "Vé đã chọn" });
  }

  it("ticks one, a range with Shift, a day or all, and clears with Escape", async () => {
    await openTab();
    await days();
    expect(chosen()).toBeNull();

    tick(ROWS.first);
    expect(chosen()).toBe("Đã chọn 1 vé · 1 khách");
    tick(ROWS.last, true); // every ticket from the first to the last listed
    expect(chosen()).toBe("Đã chọn 4 vé · 2 khách");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(chosen()).toBeNull();

    fireEvent.click(within(panel()).getByRole("checkbox", { name: "Chọn mọi vé Thứ Sáu 16/10" }));
    expect(chosen()).toBe("Đã chọn 3 vé · 1 khách");
    fireEvent.click(within(panel()).getByRole("checkbox", { name: "Chọn tất cả" }));
    expect(chosen()).toBe("Đã chọn 4 vé · 2 khách");
    fireEvent.click(within(actions()).getByRole("button", { name: "Bỏ chọn" }));
    expect(chosen()).toBeNull();
  });

  it("copies the tickets' details by customer, or their codes alone", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    try {
      await openTab();
      await days();
      fireEvent.click(within(panel()).getByRole("checkbox", { name: "Chọn tất cả" }));

      fireEvent.click(within(actions()).getByRole("button", { name: "Copy thông tin" }));
      expect(await within(actions()).findByText("Đã copy 4 vé, dán vào Zalo")).toBeVisible();
      fireEvent.click(within(actions()).getByRole("button", { name: "Copy mã vé" }));

      expect(writeText.mock.calls).toEqual([
        [
          [
            "Anh An",
            "Thứ Sáu 16/10 · 18:00–19:00 · Tennis S6 · Mã 1000002",
            "Thứ Sáu 16/10 · 19:00–20:00 · Tennis S6 · Mã 1000003",
            "Thứ Sáu 16/10 · 08:00–09:00 · Tennis S6 · Mã 1000001",
            "",
            "Chị Bình",
            "Thứ Bảy 17/10 · 18:00–19:00 · Pickleball S9 · Mã 1000004",
          ].join("\n"),
        ],
        ["1000002\n1000003\n1000001\n1000004"],
      ]);
    } finally {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("saves the pictures in one zip, marks the tickets sent and removes the cancelled", async () => {
    const app = await openTab(TICKETS, {
      "PUT /api/tickets/1000002/sent": { status: 204, body: null },
      "PUT /api/tickets/1000003/sent": { status: 204, body: null },
      "PUT /api/tickets/1000004/sent": { status: 204, body: null },
      "DELETE /api/tickets/1000001": { status: 204, body: null },
    });
    await days();
    fireEvent.click(within(panel()).getByRole("checkbox", { name: "Chọn tất cả" }));

    // The tickets that have a picture.
    expect(within(actions()).getByRole("link", { name: "Tải ảnh (2)" })).toHaveAttribute(
      "href",
      "/api/tickets/photos?code=1000002&code=1000004",
    );
    fireEvent.click(within(actions()).getByRole("button", { name: "Đánh dấu đã gửi (3)" }));
    fireEvent.click(within(actions()).getByRole("button", { name: "Xóa 1 vé đã hủy" }));

    await waitFor(() => expect(requestsTo(app.fetch, "DELETE /api/tickets/1000001")).toBe(1));
    for (const code of ["1000002", "1000003", "1000004"]) {
      expect(requestsTo(app.fetch, `PUT /api/tickets/${code}/sent`)).toBe(1);
    }
    await waitFor(() => expect(requestsTo(app.fetch, "GET /api/tickets")).toBeGreaterThan(1));
  });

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
    fireEvent.click(within(panel()).getByRole("checkbox", { name: "Chọn tất cả" }));

    // The cancelled one is left out.
    fireEvent.click(within(actions()).getByRole("button", { name: "Hủy 3 vé" }));
    const dialog = screen.getByRole("alertdialog", { name: "Hủy 3 vé" });
    expect(dialog.textContent).toContain("Máy 1 sẽ lần lượt đăng nhập tài khoản của từng vé");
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
    const sent = app.fetch.mock.calls
      .map(([request]) => request)
      .filter((request) => request.method === "POST");
    expect(await Promise.all(sent.map((request) => request.clone().json()))).toEqual([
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
    fireEvent.click(within(panel()).getByRole("checkbox", { name: "Chọn tất cả" }));
    fireEvent.click(within(actions()).getByRole("button", { name: "Hủy 3 vé" }));
    const dialog = screen.getByRole("alertdialog", { name: "Hủy 3 vé" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Có, hủy 3 vé" }));

    expect(await within(dialog).findByText("Quá giờ hủy", {}, { timeout: 4000 })).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "Hủy lại 1 vé lỗi" }));
    await waitFor(() => expect(requestsTo(app.fetch, "POST /api/tickets/cancel")).toBe(2));
    const last = app.fetch.mock.calls
      .map(([request]) => request)
      .filter((request) => request.method === "POST")
      .at(-1);
    expect(await last?.clone().json()).toEqual({ codes: ["1000003"] });
  });

  it("cancels nothing together that different machines hold", async () => {
    await openTab([
      ticket("1000002", AN),
      ticket("1000004", { ...BINH, slot: "19:00 - 20:00", machine: 2 }),
    ]);
    await days();
    fireEvent.click(within(panel()).getByRole("checkbox", { name: "Chọn tất cả" }));

    fireEvent.click(within(actions()).getByRole("button", { name: "Hủy 2 vé" }));
    const dialog = screen.getByRole("alertdialog", { name: "Hủy 2 vé" });

    expect(dialog.textContent).toContain("Các vé này của nhiều máy khác nhau");
    expect(within(dialog).getByRole("button", { name: "Có, hủy 2 vé" })).toBeDisabled();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(chosen()).toBe("Đã chọn 2 vé · 2 khách"); // the selection stays
  });
});

describe("Tickets accessibility", () => {
  it("breaks no rule as a list or as a week", async () => {
    await openTab();
    await days();
    await expectNoAxeViolations();

    fireEvent.click(within(panel()).getByRole("radio", { name: "Tuần" }));
    within(panel()).getByRole("table");
    await expectNoAxeViolations();
  });
});
