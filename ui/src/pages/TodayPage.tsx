import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { booking, useCustomers, useOverview, useRuns, useTickets } from "../api/queries";
import type { Overview } from "../api/types";
import {
  type Blocker,
  blockersOf,
  machinePath,
  sharedBlockers,
  stateOf,
  useBlockers,
} from "../blockers";
import { Alert } from "../components/Alert";
import { LinkButton } from "../components/LinkButton";
import { PageHeader } from "../components/PageHeader";
import { QueryView } from "../components/QueryView";
import { Stamp } from "../components/Stamp";
import { Loading } from "../components/States";
import { StatusBadge } from "../components/StatusBadge";
import { localToday, minutesUntil } from "../format";
import { paths } from "../paths";
import { runStamp } from "../runs";
import { useFormat } from "../useFormat";
import { useNow } from "../useNow";
import { useSetupSteps } from "../useSetupSteps";
import { LiveTicket } from "./home/LiveTicket";
import { unsentSoon } from "./management/board";
import { type MachineFacts, useMachineFacts } from "./management/machineFacts";
import { RunSlots } from "./management/RunSlots";
import { BlockerFix } from "./today/BlockerFix";
import styles from "./TodayPage.module.css";

/** A machine in a row: what it books, with which account, and whether it is ready. */
function MachineLine({ facts, blockers }: { facts: MachineFacts; blockers: Blocker[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { machine, booking: books, attached } = facts;
  const state = stateOf(blockers);
  return (
    <li className={styles.machine}>
      <div className={styles.machineHead}>
        <Link to={machinePath(machine.place)} className={styles.machineName}>
          {t("pages.ticket.instanceName", { number: machine.place + 1 })}
        </Link>
        <StatusBadge tone={state.tone}>{t(state.key)}</StatusBadge>
      </div>
      <dl className={styles.facts}>
        <div>
          <dt>{t("pages.board.books")}</dt>
          <dd>
            {books === undefined ? (
              "–"
            ) : (
              <>
                {f.court(books.court)}{" "}
                <span className={styles.slots}>
                  {books.slots.map((slot) => f.slot(slot)).join(", ")}
                </span>
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>{t("pages.board.account")}</dt>
          <dd>
            {attached === null
              ? t("pages.today.noAccount")
              : attached.account.label || attached.customer.name}
          </dd>
        </div>
      </dl>
      {blockers.length > 0 && (
        <ul className={styles.problems}>
          {blockers.map((blocker) => (
            <li key={blocker.id} className={styles.problem}>
              <span className={styles[blocker.tone]}>{blocker.text}</span>
              <BlockerFix fix={blocker.fix} />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/**
 * Whether the next 06:00 run can book, the first thing the page answers: when it starts and
 * for which day, what stops it with the fix beside each, then every machine the runs book with.
 */
function Readiness({ overview }: { overview: Overview }) {
  const { t } = useTranslation();
  const f = useFormat();
  const now = useNow();
  const { blockers } = useBlockers();
  const facts = useMachineFacts();
  const { schedule } = overview;
  const minutes = minutesUntil(now, schedule.next_start);
  const left =
    minutes >= 60
      ? t("pages.today.leftHours", { hours: Math.floor(minutes / 60), minutes: minutes % 60 })
      : t("pages.today.leftMinutes", { minutes });
  const state = stateOf(blockers);
  const shared = sharedBlockers(blockers);
  const booking = facts?.filter(({ machine }) => machine.enabled) ?? [];
  return (
    <section aria-labelledby="ready-title" className={styles.card}>
      <div className={styles.cardHead}>
        <div>
          <h2 id="ready-title" className={styles.cardTitle}>
            {t("pages.today.readyTitle", { time: f.time(schedule.next_start) })}
          </h2>
          <p className={styles.when}>
            {schedule.enabled
              ? t("pages.today.startsIn", {
                  time: f.time(schedule.next_start),
                  when: f.when(schedule.next_start, localToday(now)),
                  left,
                  day: f.date(schedule.next_play_date),
                })
              : t("pages.today.notStarting")}
          </p>
        </div>
        <StatusBadge tone={state.tone}>{t(state.key)}</StatusBadge>
      </div>
      {shared.map((blocker) => (
        <Alert
          key={blocker.id}
          tone={blocker.tone}
          title={blocker.text}
          action={<BlockerFix fix={blocker.fix} />}
        />
      ))}
      {facts === undefined ? (
        <Loading />
      ) : (
        <ul aria-label={t("pages.board.machinesTitle")} className={styles.machines}>
          {booking.map((item) => (
            <MachineLine
              key={item.machine.key}
              facts={item}
              blockers={blockersOf(blockers, item.machine.place)}
            />
          ))}
        </ul>
      )}
      <div className={styles.cardFoot}>
        <LinkButton to={paths.schedule} size="small">
          {t("pages.today.editSchedule")}
        </LinkButton>
      </div>
    </section>
  );
}

/** The newest 06:00 run of each machine: this morning's, or the day's before if none ran yet. */
function Results() {
  const { t } = useTranslation();
  const f = useFormat();
  const facts = useMachineFacts();
  const runs = (facts ?? []).flatMap(({ machine, lastRun }) =>
    lastRun === undefined ? [] : [{ machine, run: lastRun }],
  );
  const latest = runs
    .map(({ run }) => run.started_at.slice(0, 10))
    .sort()
    .at(-1);
  const today = localToday();
  const shown = runs.filter(({ run }) => run.started_at.startsWith(latest ?? "-"));
  return (
    <section aria-labelledby="results-title" className={styles.card}>
      <div className={styles.cardHead}>
        <h2 id="results-title" className={styles.cardTitle}>
          {latest === today || latest === undefined
            ? t("pages.today.results.title")
            : t("pages.today.results.latest", { day: f.date(latest, "short") })}
        </h2>
      </div>
      {facts === undefined && <Loading />}
      {facts !== undefined && shown.length === 0 && (
        <p className={styles.muted}>{t("pages.today.results.none")}</p>
      )}
      {shown.length > 0 && (
        <ul className={styles.rows}>
          {shown.map(({ machine, run }) => {
            const stamp = runStamp(t, run);
            return (
              <li key={machine.key} className={styles.row}>
                <span className={styles.rowName}>
                  {t("pages.ticket.instanceName", { number: machine.place + 1 })}
                </span>
                <Stamp tone={stamp.tone}>{stamp.text}</Stamp>
                <span className={styles.rowFill}>
                  <RunSlots run={run} />
                </span>
                <Link to={`${paths.history}?run=${run.id}`} className={styles.rowLink}>
                  {t("pages.today.results.details")}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** The tickets of today and tomorrow not yet sent to their customer. */
function Unsent() {
  const { t } = useTranslation();
  const f = useFormat();
  const tickets = useTickets();
  const customers = useCustomers();
  const unsent = unsentSoon(tickets.data ?? [], localToday());
  const name = (id: string | null) =>
    customers.data?.find((customer) => customer.id === id)?.name ??
    t("pages.today.unsent.noCustomer");
  return (
    <section aria-labelledby="unsent-title" className={styles.card}>
      <div className={styles.cardHead}>
        <h2 id="unsent-title" className={styles.cardTitle}>
          {t("pages.today.unsent.title")}
        </h2>
        {unsent.length > 0 && (
          <LinkButton to={paths.tickets} size="small">
            {t("pages.today.unsent.open")}
          </LinkButton>
        )}
      </div>
      {tickets.data === undefined ? (
        <Loading />
      ) : unsent.length === 0 ? (
        <p className={styles.muted}>{t("pages.today.unsent.none")}</p>
      ) : (
        <ul className={styles.rows}>
          {unsent.map((ticket) => (
            <li key={ticket.code} className={styles.row}>
              <span className={styles.rowName}>{name(ticket.customer)}</span>
              <span className={styles.rowFill}>
                {f.court(ticket.court)} · {f.slot(ticket.slot)} ·{" "}
                {f.date(ticket.play_date, "short")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** On a new PC, before any run: the setup steps left, one button to go on with them. */
function FirstSteps() {
  const { t } = useTranslation();
  const { left } = useSetupSteps(true);
  const runs = useRuns({ limit: 1 });
  if (left === null || left.length === 0 || runs.data === undefined || runs.data.length > 0) {
    return null;
  }
  return (
    <Alert
      tone="info"
      title={t("pages.today.first.title", { count: left.length })}
      action={
        <LinkButton to={paths.setup} variant="primary" size="small">
          {t("pages.today.first.action")}
        </LinkButton>
      }
    >
      {t("pages.today.first.text")}
    </Alert>
  );
}

/**
 * The first page: whether the next 06:00 run will book and what to fix if not, the run as it
 * goes, how this morning's went, and the tickets to send.
 */
export function TodayPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const overview = useOverview();
  return (
    <div className={styles.page}>
      <PageHeader title={t("pages.today.title")} description={f.date(localToday())} />
      <FirstSteps />
      <QueryView query={overview}>
        {(data) => (
          <>
            {data.running !== null && booking(data.running.trigger) && (
              <section aria-label={t("pages.today.live")} className={styles.live}>
                <LiveTicket runs={data.running.runs} />
              </section>
            )}
            <div className={styles.columns}>
              <Readiness overview={data} />
              <div className={styles.side}>
                <Results />
                <Unsent />
              </div>
            </div>
          </>
        )}
      </QueryView>
    </div>
  );
}
