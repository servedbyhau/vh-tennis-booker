/**
 * The address of every screen; paths stay English in both languages. The pages follow the
 * jobs, the frequent first: the overview, the schedule, the tickets, the customers, the history,
 * the settings.
 */
export const paths = {
  overview: "/",
  schedule: "/schedule",
  tickets: "/tickets",
  customers: "/customers",
  history: "/history",
  stats: "/history/stats",
  settings: "/settings",
  setup: "/settings/setup",
} as const;

/**
 * The addresses of screens there are no more, and where they lead, keeping the query: a
 * `?run=` of the old History opens that run in the new one, a `?step=` of the old Setup its step.
 */
export const OLD_PATHS = [
  ["/management", paths.overview],
  ["/management/customers", paths.customers],
  ["/management/tickets", paths.tickets],
  ["/management/quota", paths.customers],
  ["/quota", paths.customers],
  ["/management/history", paths.history],
  ["/management/stats", paths.stats],
  ["/management/money", paths.overview],
  ["/setup", paths.setup],
  ["/history/*", paths.history],
  ["/activity", paths.history],
  ["/settings/*", paths.settings],
  ["/welcome", paths.overview],
  ["/guide", paths.overview],
] as const;
