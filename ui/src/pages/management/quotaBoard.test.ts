import { describe, expect, it } from "vitest";
import { account, customer, quotaRead } from "../../test/customers";
import { canRead, entriesOf, shows, sportsOf } from "./quotaBoard";

const used = (sport: string) => ({ ...quotaRead(sport, 8), pending: 0 });

describe("sportsOf", () => {
  const customers = [
    customer("a1", {
      accounts: [account("b1", { quota: [quotaRead("pickleball", 1), quotaRead("tennis", 2)] })],
    }),
    customer("a2", {
      accounts: [
        account("b2", { quota: [quotaRead("Sân Golf", 3), quotaRead("x", 1, "2026-09")] }),
      ],
    }),
  ];

  it("lists the sports of the machines' subdivisions, then any other read in the month", () => {
    expect(sportsOf(customers, "2026-10", ["bs", "origami", "bs"])).toEqual([
      "volleyball",
      "tennis",
      "basketball",
      "football",
      "pickleball",
      "badminton",
      "multi",
      "table-tennis",
      "Sân Golf",
    ]);
    expect(sportsOf(customers, "2026-11", ["bs"])).toHaveLength(6);
  });

  it("keys a read without its sport by the app's words", () => {
    const reading = { ...quotaRead("tennis", 1), sport: null, utility: "Sân Cầu lông" };
    const old = [customer("a1", { accounts: [account("b1", { quota: [reading] })] })];

    expect(sportsOf(old, "2026-10", [])).toEqual(["Sân Cầu lông"]);
  });
});

describe("canRead", () => {
  it("reads an account with a saved login while the sport may still change", () => {
    expect(canRead(account("b1"), undefined)).toBe(true);
    expect(canRead(account("b1"), quotaRead("pickleball", 8))).toBe(true);
  });

  it("does not read one without a login, refused, or used up for good", () => {
    expect(canRead(account("b1", { phone: null }), undefined)).toBe(false);
    expect(canRead(account("b1", { login_refused_at: "2026-10-15T01:09:20" }), undefined)).toBe(
      false,
    );
    expect(canRead(account("b1"), used("tennis"))).toBe(false);
  });
});

describe("entriesOf", () => {
  it("counts none used of a sport without tickets in a month read", () => {
    const customers = [
      customer("a1", { accounts: [account("b1", { quota: [used("tennis")] }), account("b2")] }),
    ];
    const [read, unread] = entriesOf(customers, "2026-10", "pickleball");

    expect(read?.reading).toMatchObject({ sport: "pickleball", used: 0, month_limit: 8 });
    // The sport shown can still change, whatever another one is.
    expect(read?.readable).toBe(true);
    expect(unread?.reading).toBeUndefined();
    expect(entriesOf(customers, "2026-10", "tennis")[0]?.readable).toBe(false);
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
