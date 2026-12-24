/**
 * The backend's routes answered from the made-up data (data.ts), for `npm run dev:mock` and
 * the end-to-end tests. Reads answer from the data; a change is kept in memory until the
 * page reloads; what would start something on the PC (a run, a cancel, MuMu) answers as
 * started and changes nothing.
 */
import { http, HttpResponse, ws } from "msw";
import type { Customer, Settings, TaskState } from "../api/types";
import { buildData, isoDay, monthTickets, summaryOf } from "./data";

const data = buildData();
const idle: TaskState = { running: false, items: [] };

/** A JSON answer; `undefined` answers 204. */
const json = (body?: unknown, status = 200) =>
  body === undefined
    ? new HttpResponse(null, { status: 204 })
    : HttpResponse.json(body, { status });

const notFound = (detail: string) => json({ error: "not_found", detail }, 404);

/** The live feed: open, quiet. */
const live = ws.link(/\/api\/live/);

export const handlers = [
  live.addEventListener("connection", () => undefined),

  // "mock", not "ok": the end-to-end tests check it, so they never run on a real backend.
  http.get("/api/health", () => json({ status: "mock", version: data.overview.version })),
  http.get("/api/status", () => json(data.overview)),
  http.get("/api/schedule", () => json(data.overview.schedule)),
  http.put("/api/schedule", async ({ request }) => {
    const { enabled } = (await request.json()) as { enabled: boolean };
    data.overview.schedule.enabled = enabled;
    return json(data.overview.schedule);
  }),

  http.get("/api/runs", ({ request }) => {
    const query = new URL(request.url).searchParams;
    const month = query.get("month");
    const trigger = query.get("trigger");
    const dryRun = query.get("dry_run");
    const before = Number(query.get("before") ?? Infinity);
    const days = Number(query.get("days") ?? 0);
    const limit = Number(query.get("limit") ?? 50);
    let runs = data.runs.filter(
      (run) =>
        run.id < before &&
        (month === null || (run.play_date ?? "").startsWith(month)) &&
        (trigger === null || run.trigger === trigger) &&
        (dryRun === null || String(run.dry_run) === dryRun),
    );
    if (days > 0) {
      const wanted = [...new Set(runs.map((run) => run.started_at.slice(0, 10)))].slice(0, days);
      runs = runs.filter((run) => wanted.includes(run.started_at.slice(0, 10)));
    }
    return json(runs.slice(0, limit).map(summaryOf));
  }),
  http.get("/api/runs/months", () => {
    const months = new Map<string, { runs: number; booked: number }>();
    for (const run of data.runs.filter((item) => !item.dry_run && item.play_date !== null)) {
      const month = run.play_date!.slice(0, 7);
      const total = months.get(month) ?? { runs: 0, booked: 0 };
      months.set(month, { runs: total.runs + 1, booked: total.booked + run.booked });
    }
    return json([...months].map(([month, total]) => ({ month, ...total })));
  }),
  http.get("/api/runs/:id", ({ params }) => {
    const run = data.runs.find((item) => item.id === Number(params.id));
    return run === undefined ? notFound(`No run ${String(params.id)}`) : json(run);
  }),
  http.get("/api/events", ({ request }) => {
    const query = new URL(request.url).searchParams;
    const before = Number(query.get("before") ?? Infinity);
    const limit = Number(query.get("limit") ?? 50);
    const category = query.get("category");
    const steps = data.runs
      .flatMap((run) => run.steps)
      .filter((step) => step.id < before && (category === null || step.category === category))
      .sort((a, b) => b.id - a.id);
    return json(steps.slice(0, limit));
  }),
  http.post("/api/runs/dry-run", () => json({ run_id: null }, 202)),
  http.post("/api/runs/now", () => json({ run_id: null }, 202)),

  http.get("/api/tickets", ({ request }) => {
    const month = new URL(request.url).searchParams.get("month") ?? "";
    return json(data.tickets.filter((ticket) => ticket.play_date.startsWith(month)));
  }),
  http.get("/api/tickets/cancel", () => json(idle)),
  http.post("/api/tickets/cancel", () => json(idle, 202)),
  http.post("/api/tickets/cancel/stop", () => json(idle)),
  http.post("/api/tickets/:code/cancel", () => json(idle, 202)),
  http.put("/api/tickets/:code/sent", ({ params }) => {
    const ticket = data.tickets.find((item) => item.code === params.code);
    if (ticket === undefined) {
      return notFound(`No ticket ${String(params.code)}`);
    }
    ticket.sent_at = new Date().toISOString().slice(0, 23);
    return json(ticket);
  }),
  http.get("/api/tickets/:code/photo", () => notFound("No picture in the made-up data")),
  http.get("/api/customer-accounts/:id/tickets", ({ params, request }) => {
    const month = new URL(request.url).searchParams.get("month") ?? isoDay(new Date()).slice(0, 7);
    return json(monthTickets(data, String(params.id), month));
  }),

  http.get("/api/settings", () => json(data.settings)),
  http.put("/api/settings", async ({ request }) => {
    data.settings = { ...data.settings, ...((await request.json()) as Partial<Settings>) };
    return json(data.settings);
  }),
  http.put("/api/instances/:index", () => json(data.settings)),
  http.get("/api/mumu-instances", () => json({ indexes: [0, 1, 2] })),
  http.get("/api/accounts", () =>
    json(
      [0, 1, 2].map((device) => ({
        device,
        subdivision: "Origami",
        seen_at: data.overview.last_run?.started_at ?? "",
      })),
    ),
  ),

  http.get("/api/customers", () => json(data.customers)),
  http.post("/api/customers", async ({ request }) => {
    const fields = (await request.json()) as Omit<Customer, "id" | "accounts">;
    const customer: Customer = { ...fields, id: `c${data.customers.length + 1}`, accounts: [] };
    data.customers.push(customer);
    return json(customer, 201);
  }),
  http.put("/api/machines/:index/account", async ({ params, request }) => {
    const { account_id: accountId } = (await request.json()) as { account_id: string };
    for (const account of data.customers.flatMap((customer) => customer.accounts)) {
      if (account.device === Number(params.index)) {
        account.device = null;
      }
      if (account.id === accountId) {
        account.device = Number(params.index);
      }
    }
    data.overview.released = data.overview.released?.filter(
      (item) => item.device !== Number(params.index),
    );
    return json();
  }),
  http.delete("/api/machines/:index/account", ({ params }) => {
    for (const account of data.customers.flatMap((customer) => customer.accounts)) {
      if (account.device === Number(params.index)) {
        account.device = null;
      }
    }
    return json();
  }),
  http.get("/api/customer-accounts/:id/login", () => json({ phone: null, password: null })),

  http.get("/api/notifications", () => json({ enabled: true, language: "vi" })),
  http.put("/api/notifications", async ({ request }) => json(await request.json())),
  http.get("/api/zalo", () => json({ linked: false, name: null, enabled: false })),
  http.get("/api/discord", () => json({ linked: true, name: "#san-tennis", enabled: true })),
  http.get("/api/setup", () =>
    json({
      mumu: "ok",
      wake_timers: "ok",
      machines: [0, 1, 2].map((index) => ({
        mumu_index: index,
        screen: "ok",
        performance: "ok",
        app: "ok",
      })),
    }),
  ),
  http.get("/api/keep-on", () => json({ on: true, modern_standby: false })),
  http.get("/api/time-sync", () => json({ on: true, times: ["05:44"] })),
  http.get("/api/machines/quota", () => json(idle)),
  http.post("/api/machines/quota", () => json(idle, 202)),
  http.get("/api/machines/room", () => json({ room: true })),
  http.get("/api/machines/new", () => json(idle)),
  http.get("/api/app/install", () => json(idle)),
  http.post("/api/machines/:index/open", () => json()),
];
