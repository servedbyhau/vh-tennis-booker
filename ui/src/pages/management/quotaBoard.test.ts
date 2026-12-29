import { describe, expect, it } from "vitest";
import { account, customer, quotaRead } from "../../test/customers";
import { canRead, entriesOf, shows, sportsOf } from "./quotaBoard";

const used = (sport: string) => ({ ...quotaRead(sport, 8), pending: 0 });

describe("sportsOf", () => {
  it("lists the sports read in the month, each once, in the order read", () => {
    const customers = [
      customer("a1", {
        accounts: [account("b1", { quota: [quotaRead("pickleball", 1), quotaRead("tennis", 2)] })],
      }),
      customer("a2", {
        accounts: [
          account("b2", { quota: [quotaRead("tennis", 3), quotaRead("tennis", 1, "2026-09")] }),
        ],
      }),
    ];

    expect(sportsOf(customers, "2026-10")).toEqual(["pickleball", "tennis"]);
    expect(sportsOf(customers, "2026-11")).toEqual([]);
  });

  it("keys a read without its sport by the app's words", () => {
    const reading = { ...quotaRead("tennis", 1), sport: null, utility: "Sân Cầu lông" };
    const customers = [customer("a1", { accounts: [account("b1", { quota: [reading] })] })];

    expect(sportsOf(customers, "2026-10")).toEqual(["Sân Cầu lông"]);
  });
});

describe("canRead", () => {
  it("reads an account with a saved login while a sport may still change", () => {
    expect(canRead(account("b1"), [])).toBe(true);
    expect(canRead(account("b1"), [used("tennis"), quotaRead("pickleball", 8)])).toBe(true);
  });

  it("does not read one without a login, refused, or used up for good", () => {
    expect(canRead(account("b1", { phone: null }), [])).toBe(false);
    expect(canRead(account("b1", { login_refused_at: "2026-10-15T01:09:20" }), [])).toBe(false);
    expect(canRead(account("b1"), [used("tennis")])).toBe(false);
  });
});

describe("shows", () => {
  const customers = [
    customer("a1", {
      accounts: [
        account("b1", { device: 0, quota: [quotaRead("tennis", 2)] }),
        account("b2", { quota: [quotaRead("tennis", 8)] }),
        account("b3"),
      ],
    }),
  ];
  const entries = entriesOf(customers, "2026-10", "tennis");
  const ids = (filter: "all" | "notFull" | "noMachine") =>
    entries.filter((entry) => shows(entry, filter)).map((entry) => entry.account.id);

  it("keeps those with bookings left or not read, or on no machine", () => {
    expect(ids("all")).toEqual(["b1", "b2", "b3"]);
    expect(ids("notFull")).toEqual(["b1", "b3"]);
    expect(ids("noMachine")).toEqual(["b2", "b3"]);
  });
});
