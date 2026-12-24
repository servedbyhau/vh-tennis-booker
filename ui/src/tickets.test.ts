import { describe, expect, it } from "vitest";
import type { Ticket } from "./api/types";
import { ticket } from "./test/tickets";
import {
  isKind,
  photoFileName,
  photoUrl,
  slotEnd,
  ticketCustomers,
  ticketDays,
  ticketSessions,
  toSend,
  UNKNOWN,
} from "./tickets";

const TICKETS = [
  ticket("5", { play_date: "2026-10-17" }),
  ticket("4", { play_date: "2026-10-16", slot: "19:00 - 20:00", device: 1 }),
  ticket("3", { play_date: "2026-10-16", slot: "19:00 - 20:00", device: 0 }),
  ticket("2", { play_date: "2026-10-16", slot: "08:00 - 09:00", status: "cancelled" }),
  ticket("1", { play_date: "2026-10-15", status: "processing" }),
  ticket("0", { play_date: "2026-10-14" }),
];

describe("toSend", () => {
  it("leaves out a ticket sent, cancelled, played, passed unused or of a day over", () => {
    const sent = (status: Ticket["status"], sent_at: string | null = null, day = "2026-10-15") =>
      toSend(ticket("1", { status, sent_at, play_date: day }), "2026-10-15");
    expect([sent("registered"), sent("processing"), sent("other")]).toEqual([true, true, true]);
    expect([sent("registered", "2026-10-15T09:00"), sent("cancelled")]).toEqual([false, false]);
    expect([sent("used"), sent("unused")]).toEqual([false, false]);
    expect(sent("registered", null, "2026-10-14")).toBe(false);
  });
});

describe("isKind", () => {
  it("tells the tickets to come, those to send, those played and the cancelled ones", () => {
    const kinds = (["upcoming", "unsent", "past", "cancelled"] as const).map((kind) =>
      TICKETS.filter((item) => isKind(item, kind, "2026-10-15")).map(({ code }) => code),
    );
    expect(kinds).toEqual([["5", "4", "3", "1"], ["5", "4", "3", "1"], ["0"], ["2"]]);
    const used = ticket("9", { status: "used", play_date: "2026-10-15" });
    expect(isKind(used, "past", "2026-10-15")).toBe(true);
  });
});

describe("ticketDays", () => {
  it("lists the first day first, by slot and then by machine", () => {
    const days = ticketDays(TICKETS.slice(0, 5));
    expect(days.map(({ day, tickets }) => [day, tickets.map((item) => item.code)])).toEqual([
      ["2026-10-15", ["1"]],
      ["2026-10-16", ["2", "3", "4"]],
      ["2026-10-17", ["5"]],
    ]);
  });

  it("lists the newer ticket of a slot booked again first", () => {
    const days = ticketDays([ticket("100"), ticket("101")]);
    expect(days[0]?.tickets.map((item) => item.code)).toEqual(["101", "100"]);
  });
});

describe("ticketSessions", () => {
  /** Each session as its slot and its tickets' codes. */
  function sessions(list: Ticket[]) {
    return ticketSessions(list).map(({ slot, tickets }) => [slot, tickets.map(({ code }) => code)]);
  }

  it("joins the slots of a court and customer played back to back, the earliest first", () => {
    const AN = { customer: "Anh An" };
    expect(
      sessions([
        ticket("4", { slot: "20:00 - 21:00", ...AN }),
        ticket("2", { slot: "18:00 - 19:00", ...AN, account: "Căn A" }),
        ticket("3", { slot: "19:00 - 20:00", ...AN, account: "Căn B" }),
        ticket("1", { slot: "15:00 - 16:00", court: "S10 - Sân tennis", ...AN }),
      ]),
    ).toEqual([
      ["15:00 - 16:00", ["1"]],
      ["18:00 - 21:00", ["2", "3", "4"]],
    ]);
  });

  it("parts the slots of another court or customer, and those with a gap between", () => {
    expect(
      sessions([
        ticket("1", { slot: "18:00 - 19:00", customer: "Anh An" }),
        ticket("2", { slot: "19:00 - 20:00", customer: "Chị Bình" }),
        ticket("3", { slot: "19:00 - 20:00", customer: "Anh An", court: "S10 - Sân tennis" }),
        ticket("4", { slot: "21:00 - 22:00", customer: "Anh An" }),
      ]),
    ).toEqual([
      ["18:00 - 19:00", ["1"]],
      ["19:00 - 20:00", ["3"]],
      ["19:00 - 20:00", ["2"]],
      ["21:00 - 22:00", ["4"]],
    ]);
  });

  it("leaves the cancelled tickets out", () => {
    expect(
      sessions([
        ticket("1", { slot: "18:00 - 19:00" }),
        ticket("2", { slot: "19:00 - 20:00", status: "cancelled" }),
        ticket("3", { slot: "20:00 - 21:00" }),
      ]),
    ).toEqual([
      ["18:00 - 19:00", ["1"]],
      ["20:00 - 21:00", ["3"]],
    ]);
  });

  it("reads where a slot ends", () => {
    expect(slotEnd("18:00 - 19:00")).toBe("19:00");
  });
});

describe("ticketCustomers", () => {
  it("names each customer with tickets once, those not known last", () => {
    const list = [null, "Chị Bình", "Anh An", "Đức", "Anh An", null].map((customer, index) =>
      ticket(String(index), { customer }),
    );
    expect(ticketCustomers(list)).toEqual(["Anh An", "Chị Bình", "Đức", UNKNOWN]);
    expect(ticketCustomers(list.slice(1, 5))).not.toContain(UNKNOWN);
  });
});

describe("photoUrl", () => {
  it("changes when a run read the ticket again", () => {
    expect(photoUrl({ code: "1234567", seen_at: "2026-10-15T06:01:12.000" })).toBe(
      "/api/tickets/1234567/photo?seen=2026-10-15T06%3A01%3A12.000",
    );
  });
});

describe("photoFileName", () => {
  it("names the day, slot, court and code", () => {
    expect(photoFileName(ticket("1234567"), "Tennis S6")).toBe(
      "2026-10-16 18h00-19h00 Tennis S6 1234567.png",
    );
  });

  it("leaves out what a Windows file name cannot hold", () => {
    expect(photoFileName(ticket("1"), 'S1/2: "A"?')).toBe("2026-10-16 18h00-19h00 S12 A 1.png");
  });
});
