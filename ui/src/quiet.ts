import { addMinutes } from "./format";

/** No dry run or auto setup may start until this long after the start (lock.py SCHEDULE_AFTER). */
const AFTER_START_MINUTES = 5;

/**
 * No task on a machine (a cancel, a quota read, an app install, a new machine) may start from
 * this long before the wake time (lock.py TASK_AHEAD): one still going on once a booking
 * machine logged its account in would log it out again.
 */
const TASK_AHEAD_MINUTES = 30;

/** Return when the quiet time before and after a booking ends: the start time + 5 minutes. */
export function quietEnd(start: string): string {
  return addMinutes(start, AFTER_START_MINUTES);
}

/** Return "HH:MM" of `now`, on this PC's clock like the schedule's times. */
function clock(now: Date): string {
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/** The Vinhomes app takes bookings until this time (lock.py BOOKING_CLOSES). */
export const BOOKING_CLOSES = "21:00";

/** Tell whether a run may start at `now` from the app: from `opens` until the app closes. */
export function inBookingHours(now: Date, opens: string): boolean {
  const time = clock(now);
  return opens <= time && time < BOOKING_CLOSES;
}

/** Tell whether `now` falls in the quiet time, from the wake time to the start + 5 minutes. */
export function inQuietTime(now: Date, wake: string, start: string): boolean {
  const time = clock(now);
  return wake <= time && time < quietEnd(start);
}

/** Return when tasks on a machine may no longer start: half an hour before the wake time. */
export function taskTimeStart(wake: string): string {
  return addMinutes(wake, -TASK_AHEAD_MINUTES);
}

/**
 * Tell whether `now` falls in the time no task on a machine may start, from half an hour before
 * the wake time to the start + 5 minutes; it may begin the evening before a wake time past
 * midnight.
 */
export function inTaskTime(now: Date, wake: string, start: string): boolean {
  const time = clock(now);
  const begin = taskTimeStart(wake);
  const end = quietEnd(start);
  return begin <= end ? begin <= time && time < end : begin <= time || time < end;
}
