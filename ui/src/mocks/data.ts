/**
 * A made-up booker, for `npm run dev:mock`, the end-to-end tests and screenshots: three
 * machines, four customers, three weeks of 06:00 runs, their tickets and quota reads. Every
 * name, account and code is invented. Dates count from the moment the data is built, so the
 * pages look as they would on any day.
 */
import type {
  Customer,
  MonthTicket,
  Overview,
  RunDetail,
  RunSummary,
  Settings,
  SlotResult,
  Step,
  StepKind,
  Ticket,
} from "../api/types";
import { settings as baseSettings } from "../test/settings";

const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` of a local date. */
export function isoDay(moment: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${moment.getFullYear()}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}`;
}

/** The backend's local time stamp, `YYYY-MM-DDTHH:MM:SS.mmm`. */
export function stamp(moment: Date): string {
  const pad = (value: number, size = 2) => String(value).padStart(size, "0");
  return (
    `${isoDay(moment)}T${pad(moment.getHours())}:${pad(moment.getMinutes())}:` +
    `${pad(moment.getSeconds())}.${pad(moment.getMilliseconds(), 3)}`
  );
}

/** Local midnight `days` after the day of `moment`. */
function dayAfter(moment: Date, days: number): Date {
  const day = new Date(moment.getFullYear(), moment.getMonth(), moment.getDate());
  return new Date(day.getTime() + days * DAY_MS);
}

/** `moment`'s day at `hours:minutes:seconds`. */
function at(day: Date, hours: number, minutes: number, seconds = 0): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes, seconds);
}

/** A machine of the made-up PC: its MuMu instance, court, slots and account. */
interface MachinePlan {
  mumu: number;
  court: string;
  slots: string[];
  accountId: string | null;
}

const UTILITY = "Sân Tennis";
const FULL = "Slot 18:00 - 19:00 is fully booked";

const PLANS: MachinePlan[] = [
  { mumu: 0, court: "S6 - Sân tennis", slots: ["18:00 - 19:00", "19:00 - 20:00"], accountId: "a1" },
  {
    mumu: 1,
    court: "S10 - Sân tennis",
    slots: ["18:00 - 19:00", "19:00 - 20:00"],
    accountId: "a2",
  },
  { mumu: 2, court: "S6 - Sân tennis", slots: ["17:00 - 18:00"], accountId: null },
];

/** The made-up customers; `device` is the MuMu instance an account books with. */
const PEOPLE = [
  {
    id: "c1",
    name: "Nguyễn Minh Trí",
    contact: "0901 555 012",
    accounts: [["a1", "A-12", 0, 2, 2]],
  },
  { id: "c2", name: "Trần Thu Hà", contact: "0902 555 207", accounts: [["a2", "B-07", 1, 7, 1]] },
  {
    id: "c3",
    name: "Lê Quốc Anh",
    contact: "0903 555 303",
    accounts: [["a3", "C-03", null, 8, 0]],
  },
  {
    id: "c4",
    name: "Phạm Lan Phương",
    contact: "0904 555 421",
    accounts: [
      ["a4", "D-21", null, 1, 0],
      ["a5", "D-22", null, 0, 0],
    ],
  },
] as const;

/** Who an account belongs to, by its id. */
function ownerOf(accountId: string | null): { customer: string; account: string } | null {
  for (const person of PEOPLE) {
    for (const [id, label] of person.accounts) {
      if (id === accountId) {
        return { customer: person.name, account: label };
      }
    }
  }
  return null;
}

/** A small seeded generator, so every build of the data is the same. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

export interface MockData {
  overview: Overview;
  settings: Settings;
  runs: RunDetail[];
  tickets: Ticket[];
  customers: Customer[];
}

/** Build the made-up booker as it stands at `now`. */
export function buildData(now: Date = new Date()): MockData {
  const random = seeded(7);
  const today = dayAfter(now, 0);
  const month = isoDay(today).slice(0, 7);
  const runs: RunDetail[] = [];
  let stepId = 1;
  let logId = 1;

  /** Record one run of `plan` started at `start`, with a result per slot. */
  const addRun = (
    plan: MachinePlan,
    start: Date,
    trigger: string,
    results: boolean[],
    accountId: string | null = plan.accountId,
  ) => {
    const id = runs.length + 1;
    const dryRun = trigger === "dry_run";
    const play = isoDay(dayAfter(start, 2));
    const steps: Step[] = [];
    let moment = start.getTime();
    const step = (kind: StepKind, after: number, data: Record<string, unknown> = {}) => {
      moment += after * 1000;
      const category = kind.startsWith("slot_") ? "slot" : "step";
      steps.push({ id: stepId++, run_id: id, time: stamp(new Date(moment)), category, kind, data });
    };
    const slots: SlotResult[] = [];
    step("run_started", 0, { trigger, dry_run: dryRun, slots: plan.slots, version: "1.2.0" });
    step("device_ready", 6.2, { device: plan.mumu });
    step("app_ready", 14.8);
    if (trigger === "scheduled") {
      // The run waits for 06:00 once ready.
      moment = at(start, 6, 0).getTime() - 300;
    }
    step("booking_started", 0.3, {
      date: play,
      court: plan.court,
      slots: plan.slots,
      dry_run: dryRun,
    });
    plan.slots.slice(0, results.length).forEach((slot, index) => {
      const ok = results[index] ?? true;
      const seconds = Math.round((3.8 + random() * 4) * 10) / 10;
      step("slot_started", 0.1, { slot, index: index + 1, total: results.length });
      step(ok ? "slot_booked" : "slot_failed", seconds, {
        slot,
        seconds,
        commands: ok ? 16 : 11,
        ...(ok ? { dry_run: dryRun } : { reason: FULL.replace("18:00 - 19:00", slot) }),
      });
      slots.push({
        slot,
        ok,
        reason: ok ? null : FULL.replace("18:00 - 19:00", slot),
        finished_at: stamp(new Date(moment)),
        seconds,
        commands: ok ? 16 : 11,
      });
    });
    const booked = slots.filter((slot) => slot.ok).length;
    const status = booked === slots.length ? "ok" : booked > 0 ? "partial" : "failed";
    step("run_finished", 0.4, { status, booked, total: slots.length });
    const owner = ownerOf(accountId);
    runs.push({
      id,
      trigger,
      dry_run: dryRun,
      version: "1.2.0",
      started_at: stamp(start),
      finished_at: stamp(new Date(moment)),
      play_date: play,
      court: plan.court,
      status,
      error: null,
      device: plan.mumu,
      customer: owner?.customer ?? null,
      account: owner?.account ?? null,
      booked,
      total: slots.length,
      slots,
      steps,
      log_lines: [
        { id: logId++, time: stamp(start), level: "INFO", message: "court-booker 1.2.0" },
        {
          id: logId++,
          time: steps[1]?.time ?? stamp(start),
          level: "INFO",
          message: `MuMu ${plan.mumu} ready`,
        },
      ],
    });
  };

  // Three weeks of 06:00 runs, the oldest first; machine 3 had an account until last night.
  for (let back = 20; back >= 0; back -= 1) {
    const day = dayAfter(today, -back);
    if (back > 0 && back % 9 === 4) {
      continue; // a day the PC was off
    }
    PLANS.forEach((plan, index) => {
      const results =
        back === 0
          ? [[true, true], [false, true], [true]][index]!
          : plan.slots.map(() => random() < 0.82);
      addRun(plan, at(day, 5, 45, 2 + index), "scheduled", results, plan.accountId ?? "a3");
    });
    if (back % 6 === 2) {
      addRun(PLANS[0]!, at(day, 20, 14), "dry_run", [true, true]);
    }
    if (back === 5) {
      addRun(PLANS[1]!, at(day, 9, 31), "manual", [true]);
    }
  }
  runs.sort((a, b) => b.id - a.id);

  // The tickets of every real booking; those of a month before this one have no picture.
  const tickets: Ticket[] = [];
  const thisMonth = `${isoDay(today).slice(0, 7)}-01`;
  for (const run of runs) {
    if (run.dry_run || run.play_date === null) {
      continue;
    }
    const owner = PEOPLE.flatMap((person) =>
      person.accounts.map(([id, label]) => ({ id, label, name: person.name })),
    ).find((entry) => entry.label === run.account);
    run.slots
      .filter((slot) => slot.ok)
      .forEach((slot, index) => {
        const past = run.play_date! < isoDay(today);
        const code = `TN${String(run.id).padStart(4, "0")}${index + 1}`;
        const status = past
          ? run.id % 7 === 0
            ? "unused"
            : "used"
          : run.id % 11 === 0
            ? "cancelled"
            : "registered";
        const texts = {
          used: "Đã sử dụng",
          unused: "Không sử dụng",
          cancelled: "Đã hủy",
          registered: "Đã đăng ký",
        };
        const mine = run.started_at.startsWith(isoDay(today));
        tickets.push({
          code,
          device: run.device ?? 0,
          customer: owner?.name ?? null,
          account_id: owner?.id ?? null,
          account: owner?.label ?? null,
          court: run.court ?? "",
          play_date: run.play_date!,
          slot: slot.slot,
          status,
          status_text: texts[status],
          created_at: slot.finished_at.slice(0, 16),
          seen_at: run.finished_at ?? run.started_at,
          has_photo: run.play_date! >= thisMonth,
          machine: run.device ?? 0,
          sport: "tennis",
          // This morning's ticket of machine 2 is not sent yet.
          sent_at: mine && run.device === 1 ? null : (run.finished_at ?? run.started_at),
        });
      });
  }

  const readAt = stamp(at(dayAfter(today, -1), 21, 10));
  const customers: Customer[] = PEOPLE.map((person) => ({
    id: person.id,
    name: person.name,
    representative: "",
    contact: person.contact,
    note: "",
    accounts: person.accounts.map(([id, label, device, used, pending]) => ({
      id,
      label,
      phone: `09•• ••• ${id === "a1" ? "012" : id === "a2" ? "207" : "3" + id.slice(1) + "1"}`,
      device,
      quota: [
        {
          utility: UTILITY,
          sport: "tennis",
          month,
          used,
          month_limit: 8,
          pending,
          read_at: id === "a2" ? stamp(at(dayAfter(today, -3), 21, 6)) : readAt,
        },
      ],
      read_at: readAt,
    })),
  }));

  const settings: Settings = baseSettings({
    subdivision: "origami",
    court: PLANS[0]!.court,
    slots: PLANS[0]!.slots,
    wake_at: "05:45",
    mumu_index: 0,
    instances: PLANS.slice(1).map((plan) => ({
      mumu_index: plan.mumu,
      slots: plan.slots,
      subdivision: "origami",
      sport: "tennis",
      court: plan.court,
      venue_keyword: "Origami",
      days: [],
    })),
  });

  const tomorrow = dayAfter(today, 1);
  const overview: Overview = {
    version: "1.2.0",
    running: null,
    schedule: {
      enabled: true,
      wake_at: "05:45",
      start_at: "06:00",
      next_start: stamp(at(now.getHours() < 6 ? today : tomorrow, 6, 0)).slice(0, 16),
      next_play_date: isoDay(dayAfter(now.getHours() < 6 ? today : tomorrow, 2)),
    },
    last_run: summaryOf(runs[0]!),
    wake_blocked: false,
    released: [
      {
        device: 2,
        account_id: "a3",
        customer: "Lê Quốc Anh",
        account: "C-03",
        utility: UTILITY,
        month,
        lock: "used_up",
        // The read after this morning's run found the month used up.
        released_at: stamp(at(today, 6, 3)),
      },
    ],
  };

  return { overview, settings, runs, tickets, customers };
}

/** A run as the lists give it, without its steps and log lines. */
export function summaryOf(run: RunDetail): RunSummary {
  const summary: Partial<RunDetail> = { ...run };
  delete summary.steps;
  delete summary.log_lines;
  return summary as RunSummary;
}

/** The tickets of one account in one month of play, as its reads saw them. */
export function monthTickets(data: MockData, accountId: string, month: string): MonthTicket[] {
  return data.tickets
    .filter((ticket) => ticket.account_id === accountId && ticket.play_date.startsWith(month))
    .map((ticket) => ({
      code: ticket.code,
      utility: UTILITY,
      court: ticket.court,
      play_date: ticket.play_date,
      slot: ticket.slot,
      status: ticket.status,
      status_text: ticket.status_text,
      created_at: ticket.created_at,
      seen_at: ticket.seen_at,
      changes: [
        {
          status_from: null,
          status: "registered",
          status_text: "Đã đăng ký",
          seen_at: ticket.seen_at,
        },
      ],
    }));
}
