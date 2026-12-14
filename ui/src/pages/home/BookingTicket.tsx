import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../cn";
import { errorMessage } from "../../api/errors";
import { useSaveSettings } from "../../api/mutations";
import { useAccounts, useSettings } from "../../api/queries";
import type { AccountSubdivision, Overview, ScheduleState, Settings } from "../../api/types";
import {
  courtChoices,
  firstCourt,
  inSubdivision,
  isSport,
  MAX_SLOTS,
  SUBDIVISIONS,
  shownSubdivision,
  slotChoices,
  sportChoices,
  toggleSlot,
} from "../../booking";
import { Icon } from "../../components/Icon";
import { Overline } from "../../components/Overline";
import { QueryView } from "../../components/QueryView";
import { localToday } from "../../format";
import { machineAt, useMachines } from "../../machines";
import { clashes } from "../../readiness";
import { useFormat } from "../../useFormat";
import { TicketFrame } from "./TicketFrame";

/** The classes of the ticket's parts. */
const styles = {
  /* What the run books: the day and the court side by side, the slots on a row of their own,
     so no value moves when the court's name is long. */
  summary:
    "mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-12 gap-y-4 [&_dd]:m-0 [&_dd]:text-2xl [&_dd]:leading-tight [&_dd]:font-semibold [&_dd]:tracking-tight",
  pale: "[&_dd]:text-muted",
  field: "flex min-w-0 flex-col gap-1",
  slotsField: "col-span-full",
  chosen: "flex flex-wrap gap-x-5 gap-y-1",
  chosenSlot: "inline-flex items-center gap-2 whitespace-nowrap",
  /* That the daily switch is off. */
  plan: "mt-1 flex items-center gap-2 text-md text-muted [&_strong]:text-ink",
  /* The choices, as tall as they are: the page scrolls, not the ticket. */
  body: "relative pb-6",
  off: "text-md text-muted",
  choices: "flex flex-col gap-5 aria-busy:[&_button]:cursor-progress",
  group: "flex flex-col gap-2",
  buttons: "flex gap-1.5",
  wrap: "flex-wrap",
  /* Every choice alike: white with a light edge; the chosen one blue, with a tick. */
  choice:
    "inline-flex min-h-(--touch-target) cursor-pointer items-center gap-1.5 rounded-button border border-line bg-field text-ink hover:bg-tint aria-pressed:border-stamp aria-pressed:bg-highlight-soft aria-pressed:text-info-text aria-pressed:before:font-bold aria-pressed:before:content-['✓']",
  court: "min-w-15 justify-center px-4 text-md font-semibold",
  sport: "px-4 text-md font-semibold",
  slotsHead: "flex items-baseline justify-between gap-3",
  note: "text-xs text-muted",
  warning: "text-xs text-warning-text",
  grid: "grid grid-cols-7 gap-x-2 gap-y-2.5",
  slot: "relative min-h-(--touch-target) cursor-pointer rounded-button border border-line bg-field px-1 text-sm font-semibold text-ink hover:bg-tint aria-pressed:border-stamp aria-pressed:bg-highlight-soft aria-pressed:text-info-text",
  /* With two slots chosen the others take no more: they fade. */
  blocked: "cursor-not-allowed bg-transparent text-faint hover:bg-transparent",
  /* A slot another machine books on the same court: a warning edge and its icon on it. */
  clash:
    "border-warning-border bg-warning-bg aria-pressed:border-warning-text aria-pressed:bg-warning-bg",
  clashIcon: "absolute bottom-px left-1 flex text-xs text-warning-text",
  /* The booking order, a badge on the corner. */
  order:
    "absolute -top-2.5 -right-2 grid size-5.5 place-items-center rounded-full bg-stamp text-xs text-on-ink ring-2 ring-paper",
} as const;

/** The slots sit in rows of this many: the six of the morning, then the seven after. */
const GRID_COLUMNS = 7;

/** What one MuMu instance books: the top of the settings, or one of their instances. */
type Booking = Pick<Settings, "mumu_index" | "slots" | "subdivision" | "sport" | "court">;

/** Return the subdivision the account of MuMu instance `index` told last, if any. */
function toldBy(accounts: readonly AccountSubdivision[] | undefined, index: number) {
  return accounts?.find((account) => account.device === index)?.subdivision;
}

/** Return what instance `index` books (0: the top of the settings), the last if it is gone. */
function bookingOf(settings: Settings, index: number): { index: number; booking: Booking } {
  const all = [settings, ...settings.instances];
  const place = Math.min(index, all.length - 1);
  return { index: place, booking: all[place] ?? settings };
}

/** Return the settings with ``change`` made to instance ``index`` (0: the top). */
function changed(settings: Settings, index: number, change: Partial<Booking>): Settings {
  if (index === 0) {
    return { ...settings, ...change };
  }
  const instances = settings.instances.map((instance, place) =>
    place === index - 1 ? { ...instance, ...change } : instance,
  );
  return { ...settings, instances };
}

type SaveSettings = ReturnType<typeof useSaveSettings>;

/** Return the settings to show: while a save is on its way, what it saves. */
function shownSettings(saved: Settings, save: SaveSettings): Settings {
  return save.isPending && save.variables !== undefined ? save.variables : saved;
}

interface NextBookingProps {
  schedule: ScheduleState;
  /** What the choices below hold, `undefined` until the settings have loaded. */
  booking: Booking | undefined;
}

/**
 * The top of the ticket shows what is set, and only that: the play day (always two days after
 * the start) and the court side by side, and the slots in booking order (the choices below
 * number them) on a row of their own, as the choices below hold them; the rows stay put whatever
 * the court's name. While the daily switch is off a line says that nothing is booked.
 */
function NextBooking({ schedule, booking }: NextBookingProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const when = f.when(schedule.next_start, localToday());
  return (
    <>
      <Overline as="h2" id="next-title">
        {t("pages.ticket.title")}
      </Overline>
      <dl className={schedule.enabled ? styles.summary : `${styles.summary} ${styles.pale}`}>
        <div className={styles.field}>
          <Overline as="dt">{t("pages.ticket.day")}</Overline>
          <dd>{f.date(schedule.next_play_date, "short")}</dd>
        </div>
        <div className={styles.field}>
          <Overline as="dt">{t("pages.ticket.court")}</Overline>
          <dd>{booking === undefined ? "–" : f.court(booking.court)}</dd>
        </div>
        <div className={`${styles.field} ${styles.slotsField}`}>
          <Overline as="dt">{t("pages.ticket.chosenSlots")}</Overline>
          <dd className={styles.chosen}>
            {booking === undefined
              ? "–"
              : booking.slots.map((slot) => (
                  <span key={slot} className={styles.chosenSlot}>
                    {f.slot(slot)}
                  </span>
                ))}
          </dd>
        </div>
      </dl>
      {!schedule.enabled && (
        <p className={styles.plan}>
          <Icon name="clock" />
          <strong>{t("pages.ticket.offTitle")}</strong> {t("pages.ticket.offLine", { when })}
        </p>
      )}
    </>
  );
}

interface ChoicesProps {
  saved: Settings;
  save: SaveSettings;
  /** The subdivision each account told last, `undefined` until read. */
  accounts: readonly AccountSubdivision[] | undefined;
  /** Where the choices shown are in the settings (0: the top, then each instance). */
  instance: number;
}

/**
 * The subdivision, sport, court and slots to book, for each MuMu instance when several book
 * side by side, each with its own account. Each press saves at once: the whole settings go
 * back as they came with the one change, so the developer's values stay; another sport takes
 * its first court, another subdivision keeps the sport if it has it. Presses wait while a save
 * is on its way, so two saves never cross. The subdivision follows the account until one is
 * pressed.
 */
function Choices({ saved, save, accounts, instance }: ChoicesProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const [warning, setWarning] = useState<string | null>(null);
  const busy = save.isPending;
  const settings = shownSettings(saved, save);
  const { index, booking: shown } = bookingOf(settings, instance);
  const { booking: own } = bookingOf(saved, index);
  const full = shown.slots.length >= MAX_SLOTS;
  const told = toldBy(accounts, shown.mumu_index);
  const subdivision = shownSubdivision(shown.subdivision, told);
  const byAccount = shown.subdivision === "" && told !== undefined;
  const machines = useMachines();
  const place = machines.find((machine) => machine.entry === index)?.place;
  // As the choices hold it: told at the press that makes two machines book the same.
  const clashing = clashes(settings, machines).filter(
    ({ places }) => place !== undefined && places.includes(place),
  );
  const clash = clashing[0];

  function choose(change: Partial<Booking>) {
    if (busy) {
      return;
    }
    setWarning(null);
    save.mutate(changed(saved, index, change));
  }

  function toggle(slot: string) {
    if (busy) {
      return;
    }
    const chosen = shown.slots.includes(slot);
    if (chosen && shown.slots.length === 1) {
      setWarning(t("pages.ticket.oneSlot"));
    } else if (!chosen && full) {
      setWarning(t("pages.ticket.full", { max: MAX_SLOTS }));
    } else {
      choose({ slots: toggleSlot(shown.slots, slot) });
    }
  }

  let note = <span className={styles.note}>{t("pages.ticket.pressToSave")}</span>;
  if (warning !== null) {
    note = <span className={styles.warning}>{warning}</span>;
  } else if (save.isError) {
    note = <span className={styles.warning}>{errorMessage(t, save.error)}</span>;
  } else if (clash !== undefined) {
    note = (
      <span className={styles.warning}>
        {t("pages.ticket.clash", {
          machines: clash.places
            .filter((other) => other !== place)
            .map((other) => other + 1)
            .join(", "),
          slot: f.slot(clash.slot),
        })}
      </span>
    );
  } else if (busy) {
    note = <span className={styles.note}>{t("pages.ticket.saving")}</span>;
  } else if (save.isSuccess) {
    note = <span className={styles.note}>{t("pages.ticket.saved")}</span>;
  }

  // A court set by hand stays a choice, but not under another sport on its way.
  const courts = courtChoices(
    subdivision,
    shown.sport,
    own.sport === shown.sport ? own.court : shown.court,
  );
  const { morning, afternoon } = slotChoices(shown.slots);
  // The morning row keeps its empty places, so the afternoon starts a row of its own.
  const gaps = (GRID_COLUMNS - (morning.length % GRID_COLUMNS)) % GRID_COLUMNS;
  const cells = [...morning, ...Array<null>(gaps).fill(null), ...afternoon];

  return (
    <div aria-busy={busy} className={styles.choices}>
      <div role="group" aria-labelledby="subdivision-label" className={styles.group}>
        <div className={styles.slotsHead}>
          <Overline as="span" id="subdivision-label">
            {t("pages.ticket.subdivision")}
          </Overline>
          {byAccount && <span className={styles.note}>{t("pages.ticket.byAccount")}</span>}
        </div>
        <div className={styles.buttons}>
          {SUBDIVISIONS.map((item) => {
            const on = subdivision.id === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={on}
                aria-disabled={busy || undefined}
                className={`${styles.choice} ${styles.court}`}
                onClick={() =>
                  shown.subdivision !== item.id && choose(inSubdivision(item, shown.sport))
                }
              >
                {item.name}
              </button>
            );
          })}
        </div>
      </div>

      <div role="group" aria-labelledby="sport-label" className={styles.group}>
        <Overline as="span" id="sport-label">
          {t("pages.ticket.sport")}
        </Overline>
        <div className={`${styles.buttons} ${styles.wrap}`}>
          {sportChoices(subdivision, shown.sport).map((sport) => {
            const on = shown.sport === sport;
            return (
              <button
                key={sport}
                type="button"
                aria-pressed={on}
                aria-disabled={busy || undefined}
                className={`${styles.choice} ${styles.sport}`}
                onClick={() => !on && choose({ sport, court: firstCourt(subdivision, sport) })}
              >
                {isSport(sport) ? t(`sports.${sport}`) : sport}
              </button>
            );
          })}
        </div>
      </div>

      <div role="group" aria-labelledby="court-label" className={styles.group}>
        <Overline as="span" id="court-label">
          {t("pages.ticket.court")}
        </Overline>
        <div className={`${styles.buttons} ${styles.wrap}`}>
          {courts.map((court) => {
            const on = shown.court === court;
            return (
              <button
                key={court}
                type="button"
                aria-pressed={on}
                aria-disabled={busy || undefined}
                className={`${styles.choice} ${styles.court}`}
                onClick={() => !on && choose({ court })}
              >
                {f.courtLabel(court)}
              </button>
            );
          })}
        </div>
      </div>

      <div role="group" aria-labelledby="slots-label" className={styles.group}>
        <div className={styles.slotsHead}>
          <Overline as="span" id="slots-label">
            {t("pages.ticket.slots", { max: MAX_SLOTS })}
          </Overline>
          <span aria-live="polite">{note}</span>
        </div>
        <div className={styles.grid}>
          {cells.map((slot, index) => {
            if (slot === null) {
              return <span key={`gap-${index}`} aria-hidden="true" />;
            }
            const order = shown.slots.indexOf(slot) + 1;
            const blocked = order === 0 && full;
            const others = clashing
              .find((item) => item.slot === slot)
              ?.places.filter((other) => other !== place)
              .map((other) => other + 1)
              .join(", ");
            const classes = [styles.slot, blocked && styles.blocked, others && styles.clash];
            return (
              <button
                key={slot}
                type="button"
                aria-pressed={order > 0}
                aria-disabled={busy || blocked || undefined}
                className={cn(...classes)}
                onClick={() => toggle(slot)}
              >
                {f.slot(slot)}
                {/* Its order in words for screen readers, so its name starts with what shows. */}
                {order > 0 && (
                  <span className="sr-only">
                    {others
                      ? t("pages.ticket.slotOrderClash", { order, machines: others })
                      : t("pages.ticket.slotOrder", { order })}
                  </span>
                )}
                {others && (
                  <span className={styles.clashIcon}>
                    <Icon name="warn" />
                  </span>
                )}
                {order > 0 && (
                  <span aria-hidden="true" className={styles.order}>
                    {order}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface BookingTicketProps {
  overview: Overview;
  /** The machine shown (0: the first), chosen among the machines beside it. */
  machine: number;
}

/**
 * The next booking as a ticket in two parts: on top what is set (the play day, court and
 * slots), under the perforation the sport, court and slots to choose, saved on each press. A
 * press shows on top at once, as the save goes out.
 */
export function BookingTicket({ overview, machine }: BookingTicketProps) {
  const { t } = useTranslation();
  const settings = useSettings();
  const accounts = useAccounts();
  const save = useSaveSettings();
  const machines = useMachines();
  const shown = machineAt(machines, machine);
  const { entry } = shown;
  const { schedule } = overview;
  const booking =
    settings.data === undefined || entry === null
      ? undefined
      : bookingOf(shownSettings(settings.data, save), entry).booking;
  return (
    <TicketFrame
      aria-labelledby="next-title"
      top={<NextBooking schedule={schedule} booking={booking} />}
    >
      <div className={styles.body}>
        {entry === null ? (
          <p className={styles.off}>{t("pages.ticket.useOff", { number: shown.place + 1 })}</p>
        ) : (
          <QueryView query={settings}>
            {(saved) => (
              // Keyed by the machine, so a warning of one is gone on another.
              <Choices
                key={shown.key}
                saved={saved}
                save={save}
                accounts={accounts.data}
                instance={entry}
              />
            )}
          </QueryView>
        )}
      </div>
    </TicketFrame>
  );
}
