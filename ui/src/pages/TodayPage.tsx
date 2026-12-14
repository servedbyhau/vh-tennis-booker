import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { booking, useOverview, useRuns } from "../api/queries";
import type { Overview, RunSummary } from "../api/types";
import {
  type Blocker,
  blockersOf,
  machinePath,
  sharedBlockers,
  stateOf,
  useBlockers,
} from "../blockers";
import { Alert } from "../components/Alert";
import { Icon, type IconName } from "../components/Icon";
import { LinkButton } from "../components/LinkButton";
import { PageHeader } from "../components/PageHeader";
import { QueryView } from "../components/QueryView";
import { Loading } from "../components/States";
import type { StatusTone } from "../components/tone";
import { localToday, minutesUntil } from "../format";
import { paths } from "../paths";
import { failureReason } from "../reasons";
import { useFormat } from "../useFormat";
import { useNow } from "../useNow";
import { useSetupSteps } from "../useSetupSteps";
import { LiveTicket } from "./home/LiveTicket";
import { type MachineFacts, useMachineFacts } from "./management/machineFacts";
import { BlockerFix } from "./today/BlockerFix";
import styles from "./TodayPage.module.css";

/** The icon of each tone: done, to look at, stopped. */
const TONE_ICONS: Partial<Record<StatusTone, IconName>> = {
  success: "check",
  warning: "warn",
  danger: "failed",
};

/** The edge of a machine's tile that something stops or that needs a look. */
const TILE_TONES: Partial<Record<StatusTone, string>> = {
  warning: styles.tileWarning,
  danger: styles.tileDanger,
};

/** A tone shown as its icon alone, `label` saying it to screen readers and on hover. */
function Mark({ tone, label }: { tone: StatusTone; label: string }) {
  return (
    <span role="img" aria-label={label} title={label} className={`${styles.mark} ${styles[tone]}`}>
      <Icon name={TONE_ICONS[tone] ?? "info"} />
    </span>
  );
}

/** A part's title line: its icon, its title, then short facts with an icon each. */
function PartHead({
  icon,
  id,
  title,
  children,
}: {
  icon: IconName;
  id: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className={styles.head}>
      <span className={styles.headIcon}>
        <Icon name={icon} />
      </span>
      <h2 id={id} className={styles.title}>
        {title}
      </h2>
      {children}
    </div>
  );
}

/** Return a count's tone: all of it, some, none. */
function countTone(done: number, total: number): StatusTone {
  if (done === total) {
    return "success";
  }
  return done === 0 ? "danger" : "warning";
}

/** One machine's 06:00 run: each slot booked or not, with why in a few words. */
function MorningTile({ place, run }: { place: number; run: RunSummary }) {
  const { t } = useTranslation();
  const f = useFormat();
  const slots = [...run.slots].sort((a, b) => a.slot.localeCompare(b.slot));
  return (
    <li className={styles.tile}>
      <div className={styles.tileHead}>
        <Icon name="machine" />
        <Link to={`${paths.history}?run=${run.id}`} className={styles.name}>
          {t("pages.ticket.instanceName", { number: place + 1 })}
        </Link>
        {run.court !== null && <span className={styles.court}>{f.courtLabel(run.court)}</span>}
      </div>
      {slots.length === 0 ? (
        <p className={styles.line}>
          <Mark tone="danger" label={t("pages.today.morning.failed")} />
          <span className={styles.why}>{failureReason(t, f, run.error)}</span>
        </p>
      ) : (
        <ul className={styles.lines}>
          {slots.map((slot) => (
            <li key={slot.slot} className={styles.line}>
              <Mark
                tone={slot.ok ? "success" : "danger"}
                label={t(slot.ok ? "pages.today.morning.booked" : "pages.today.morning.failed")}
              />
              <span className={styles.time}>{f.slotStart(slot.slot)}</span>
              {!slot.ok && <span className={styles.why}>{failureReason(t, f, slot.reason)}</span>}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** How the newest 06:00 run went on each machine: this morning's, or the day's before. */
function Morning() {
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
  const shown = runs.filter(({ run }) => run.started_at.startsWith(latest ?? "-"));
  const booked = shown.reduce((sum, { run }) => sum + run.booked, 0);
  const total = shown.reduce((sum, { run }) => sum + run.total, 0);
  const play = shown.find(({ run }) => run.play_date !== null)?.run.play_date ?? null;
  return (
    <section aria-labelledby="morning-title" className={styles.part}>
      <PartHead
        icon="morning"
        id="morning-title"
        title={
          latest === localToday() || latest === undefined
            ? t("pages.today.morning.title")
            : t("pages.today.morning.before", { day: f.date(latest, "short") })
        }
      >
        {play !== null && (
          <span className={styles.fact} title={t("pages.today.playDay")}>
            <Icon name="day" />
            {f.date(play, "short")}
          </span>
        )}
        {total > 0 && (
          <span className={`${styles.count} ${styles[countTone(booked, total)]}`}>
            {t("pages.today.morning.count", { booked, total })}
          </span>
        )}
      </PartHead>
      {facts === undefined && <Loading />}
      {facts !== undefined && shown.length === 0 && (
        <p className={styles.muted}>{t("pages.today.morning.none")}</p>
      )}
      {shown.length > 0 && (
        <ul aria-label={t("pages.today.morning.title")} className={styles.tiles}>
          {shown.map(({ machine, run }) => (
            <MorningTile key={machine.key} place={machine.place} run={run} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** A machine of the next run: its account and slots, or what stops it with the fix. */
function NextTile({ facts, blockers }: { facts: MachineFacts; blockers: Blocker[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { machine, booking: books, attached } = facts;
  const state = stateOf(blockers);
  const stopped = state.tone === "danger";
  const slots = [...(books?.slots ?? [])].sort();
  return (
    <li className={`${styles.tile} ${TILE_TONES[state.tone] ?? ""}`}>
      <div className={styles.tileHead}>
        <Icon name="machine" />
        <Link to={machinePath(machine.place)} className={styles.name}>
          {t("pages.ticket.instanceName", { number: machine.place + 1 })}
        </Link>
        <Mark tone={state.tone} label={t(state.key)} />
      </div>
      {attached !== null && (
        <p className={styles.line}>
          <Icon name="person" />
          <span className={styles.account}>{attached.account.label || attached.customer.name}</span>
        </p>
      )}
      {books !== undefined && (
        <div className={styles.line}>
          <Icon name="court" />
          <span className={styles.court}>{f.courtLabel(books.court)}</span>
          <span className={styles.chips}>
            {slots.map((slot) => (
              <span key={slot} className={`${styles.chip} ${stopped ? styles.dropped : ""}`}>
                {f.slotStart(slot)}
              </span>
            ))}
          </span>
        </div>
      )}
      {blockers.map((blocker) => (
        <div key={blocker.id} className={styles.problem}>
          <p className={`${styles.line} ${styles[blocker.tone]}`} title={blocker.text}>
            <Icon name={TONE_ICONS[blocker.tone] ?? "warn"} />
            <span>{blocker.brief}</span>
          </p>
          <BlockerFix fix={blocker.fix} />
        </div>
      ))}
    </li>
  );
}

/**
 * Whether the next 06:00 run will book: when it starts and for which day, how many machines
 * will book, what stops the whole PC, then each machine with what stops it beside its fix.
 */
function NextRun({ overview }: { overview: Overview }) {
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
  const shared = sharedBlockers(blockers);
  const stopsAll = shared.some(({ tone }) => tone === "danger");
  const booking = facts?.filter(({ machine }) => machine.enabled) ?? [];
  const ready = stopsAll
    ? 0
    : booking.filter(
        ({ machine }) => stateOf(blockersOf(blockers, machine.place)).tone !== "danger",
      ).length;
  return (
    <section aria-labelledby="next-title" className={styles.part}>
      <PartHead
        icon="alarm"
        id="next-title"
        title={t("pages.today.next.title", {
          time: f.time(schedule.next_start),
          when: f.when(schedule.next_start, localToday(now)),
        })}
      >
        {schedule.enabled && (
          <>
            <span className={styles.fact} title={t("pages.today.playDay")}>
              <Icon name="day" />
              {f.date(schedule.next_play_date, "short")}
            </span>
            <span className={styles.fact} title={t("pages.today.next.left")}>
              <Icon name="left" />
              {left}
            </span>
          </>
        )}
        {booking.length > 0 && (
          <span className={`${styles.count} ${styles[countTone(ready, booking.length)]}`}>
            {t("pages.today.next.count", { ready, total: booking.length })}
          </span>
        )}
        <span className={styles.edit}>
          <LinkButton to={paths.schedule} size="small">
            <Icon name="edit" />
            {t("pages.today.editSchedule")}
          </LinkButton>
        </span>
      </PartHead>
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
        <ul aria-label={t("pages.board.machinesTitle")} className={styles.tiles}>
          {booking.map((item) => (
            <NextTile
              key={item.machine.key}
              facts={item}
              blockers={blockersOf(blockers, item.machine.place)}
            />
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
 * The first page, two parts in the order of time: how this morning's 06:00 run went, then
 * whether the next one will book and what to fix if not; the run as it goes above both.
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
            <Morning />
            <NextRun overview={data} />
          </>
        )}
      </QueryView>
    </div>
  );
}
