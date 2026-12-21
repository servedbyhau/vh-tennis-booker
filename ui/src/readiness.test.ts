import { describe, expect, it } from "vitest";
import { machinesOf } from "./machines";
import { staleReads, withoutAccount } from "./readiness";
import { account, customer } from "./test/customers";
import { settings } from "./test/settings";

/** MuMu instance `index` books `court` at `slots`. */
function instance(index: number, court: string, slots: string[]) {
  return {
    mumu_index: index,
    slots,
    subdivision: "",
    sport: "tennis",
    court,
    venue_keyword: "Origami",
    days: [],
  };
}

const S6 = "S6 - Sân tennis";
const S8 = "S8 - Sân tennis";
const TWO = settings({
  court: S6,
  slots: ["18:00 - 19:00", "19:00 - 20:00"],
  instances: [instance(1, S8, ["18:00 - 19:00"])],
});

describe("withoutAccount", () => {
  const machines = machinesOf(TWO);

  it("names the machines that book without a chosen account", () => {
    const an = customer("a1", { accounts: [account("b1", { device: 0 }), account("b2")] });
    expect(withoutAccount(machines, [an]).map(({ place }) => place)).toEqual([1]);
  });

  it("leaves out a machine switched off", () => {
    const an = customer("a1", {
      accounts: [account("b1", { device: 0 }), account("b2", { device: 1 })],
    });
    expect(withoutAccount(machines, [an])).toEqual([]); // machine 3 is off
  });

  it("asks for none while there is no account to choose", () => {
    expect(withoutAccount(machines, [])).toEqual([]);
    expect(withoutAccount(machines, [customer("a1")])).toEqual([]);
  });

  it("asks for none before the machines are known", () => {
    expect(
      withoutAccount(machinesOf(undefined), [customer("a1", { accounts: [account("b1")] })]),
    ).toEqual([]);
  });
});

describe("staleReads", () => {
  const machines = machinesOf(TWO);
  const now = new Date("2026-10-16T06:00:00");

  function on(fields: Parameters<typeof account>[1]) {
    return [customer("a1", { accounts: [account("b1", { device: 1, ...fields })] })];
  }

  it("names a machine whose account was read in full more than a day and a margin ago", () => {
    expect(staleReads(machines, on({ read_at: "2026-10-15T03:59:00.000" }), now)).toEqual([
      { place: 1, customer: "a1", since: "2026-10-15T03:59:00.000" },
    ]);
    expect(staleReads(machines, on({ read_at: "2026-10-15T21:06:00.000" }), now)).toEqual([]);
  });

  it("names a machine whose account's read failed since, from its last read in full", () => {
    const failed = { read_at: "2026-10-15T06:03:00.000", not_read_at: "2026-10-15T21:07:00.000" };
    expect(staleReads(machines, on(failed), now)).toEqual([
      { place: 1, customer: "a1", since: "2026-10-15T06:03:00.000" },
    ]);
    expect(staleReads(machines, on({ not_read_at: "2026-10-15T21:07:00.000" }), now)).toEqual([
      { place: 1, customer: "a1", since: "2026-10-15T21:07:00.000" },
    ]);
  });

  it("leaves out an account never read, and a machine without one", () => {
    expect(staleReads(machines, on({}), now)).toEqual([]);
    expect(staleReads(machines, [], now)).toEqual([]);
  });
});
