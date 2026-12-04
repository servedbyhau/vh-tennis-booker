import { describe, expect, it } from "vitest";
import type { Ticket } from "./api/types";
import { ticket } from "./test/tickets";
import {
  photoFileName,
  photoUrl,
  ticketCustomers,
  ticketDays,
  ticketGroups,
  ticketsToUse,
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

describe("ticketsToUse", () => {
  it("keeps the tickets to play, today's too, the cancelled ones as well", () => {
    const codes = ticketsToUse(TICKETS, "2026-10-15").map(({ code }) => code);
    expect(codes).toEqual(["5", "4", "3", "2", "1"]);
  });
});

describe("toSend", () => {
  it("leaves out a ticket sent, cancelled, played or passed unused", () => {
    const sent = (status: Ticket["status"], sent_at: string | null = null) =>
      toSend(ticket("1", { status, sent_at }));
    expect([sent("registered"), sent("processing"), sent("other")]).toEqual([true, true, true]);
    expect([sent("registered", "2026-10-15T09:00"), sent("cancelled")]).toEqual([false, false]);
    expect([sent("used"), sent("unused")]).toEqual([false, false]);
  });
});

describe("ticketGroups", () => {
  it("groups a day's tickets by account, the first slot's first, the cancelled ones last", () => {
    const groups = ticketGroups([
      ticket("1", { slot: "17:00 - 18:00", account_id: "b", status: "cancelled" }),
      ticket("2", { slot: "18:00 - 19:00", account_id: "a" }),
      ticket("3", { slot: "19:00 - 20:00", account_id: "b" }),
      ticket("4", { slot: "19:00 - 20:00", device: 2 }), // no account known: its machine
    ]);
    expect(groups.map(({ key, tickets }) => [key, tickets.map(({ code }) => code)])).toEqual([
      ["b", ["3", "1"]],
      ["a", ["2"]],
      ["device 2", ["4"]],
    ]);
  });
});

describe("ticketDays", () => {
  it("lists the next day first, by slot and then by machine", () => {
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
