"""The run lock: one task drives the emulator at a time.

Runs take it (the scheduled run, dry runs, command-line runs); viewing pages and saving
settings do not. The lock is a JSON file in the data folder that names its holder: the
process id and start time, what started the run and when it took the lock.
"""

from __future__ import annotations

import json
import logging
import os
import time
from dataclasses import asdict, dataclass
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Callable, Protocol

from court_booker import processes
from court_booker.clock import parse_time
from court_booker.errors import LockHeldError, RequestError
from court_booker.events import EventKind, Reporter

logger = logging.getLogger(__name__)

TAKE_OVER_AHEAD = timedelta(minutes=2)
"""The scheduled run stops a run still holding the lock this long before the start time."""
SCHEDULE_AFTER = timedelta(minutes=5)
"""How long after the start time the scheduled run keeps the emulator to itself."""
TASK_AHEAD = timedelta(minutes=30)
"""How long before the wake time a task on a machine may no longer start or take its next job.

A task logs other accounts in on the check machine and may last many minutes; one going on after
a booking machine logged its account in at the wake time would log it out a second time, which
ends that machine's run. The evening quota read ends this long before the wake time too."""

_ATTEMPTS = 3
"""Tries to take the lock when others clear or release it at the same moment."""
_WAIT_STEP = 1.0
_STOP_STEP = 0.1
_STOP_TIMEOUT = 5.0
"""Seconds a stopped run gets to end before its lock is taken anyway."""


class ProcessTable(Protocol):
    """The processes of the machine, as :mod:`court_booker.processes` sees them."""

    def current(self) -> tuple[int, float]: ...

    def is_running(self, pid: int, started: float) -> bool: ...

    def stop(self, pid: int) -> None: ...


@dataclass(frozen=True)
class Holder:
    """The run named in the lock file."""

    pid: int
    process_started: float
    trigger: str
    since: str

    def describe(self) -> str:
        return f"{self.trigger} run (pid {self.pid}) since {self.since[11:19]}"

    def fields(self) -> dict[str, Any]:
        """Return the details reported in events."""
        return {"trigger": self.trigger, "pid": self.pid, "since": self.since}


UNREADABLE = Holder(pid=-1, process_started=0.0, trigger="unknown", since="")
"""Stands for a lock file whose content cannot be read."""


def schedule_window(day: date, wake_at: str, start_at: str) -> tuple[datetime, datetime]:
    """Return when the scheduled run keeps the emulator to itself on ``day``.

    It runs from the wake time to :data:`SCHEDULE_AFTER` past the start time; no dry run
    may start then.
    """
    begin = datetime.combine(day, parse_time(wake_at, "wake time"))
    end = datetime.combine(day, parse_time(start_at, "start time")) + SCHEDULE_AFTER
    return begin, end


BOOKING_CLOSES = "21:00"
"""The Vinhomes app takes bookings from the start time to this time (field notes)."""


def check_booking_hours(now: datetime, opens: str, task: str) -> None:
    """Refuse ``task`` (a booking or a dry run started from the app) before ``opens`` or from
    :data:`BOOKING_CLOSES`, while the app would only say it is closed."""
    begin = datetime.combine(now.date(), parse_time(opens, "start time"))
    end = datetime.combine(now.date(), parse_time(BOOKING_CLOSES, "closing time"))
    if not begin <= now < end:
        raise RequestError(f"No {task} before {begin:%H:%M} or from {end:%H:%M}: the app is closed")


def check_quiet_time(now: datetime, wake_at: str, start_at: str, task: str) -> None:
    """Refuse ``task`` (a dry run, auto setup) while the scheduled run owns the emulator."""
    begin, end = schedule_window(now.date(), wake_at, start_at)
    if begin <= now < end:
        raise RequestError(
            f"No {task} from {begin:%H:%M} to {end:%H:%M}: the scheduled run uses the emulator"
        )


def task_window(now: datetime, wake_at: str, start_at: str) -> tuple[datetime, datetime] | None:
    """Return the window around the scheduled run that ``now`` falls in, from
    :data:`TASK_AHEAD` before the wake time to the end of :func:`schedule_window`; ``None``
    outside it."""
    for day in (now.date(), now.date() + timedelta(days=1)):  # a wake time just past midnight
        begin, end = schedule_window(day, wake_at, start_at)
        if begin - TASK_AHEAD <= now < end:
            return begin - TASK_AHEAD, end
    return None


def check_task_time(now: datetime, wake_at: str, start_at: str, task: str) -> None:
    """Refuse ``task`` on a machine (a cancel, a quota read, an app install, a new machine,
    opening MuMu) from :data:`TASK_AHEAD` before the wake time to the end of the quiet time, so
    it is over before the scheduled run logs its machines in."""
    window = task_window(now, wake_at, start_at)
    if window is not None:
        begin, end = window
        raise RequestError(
            f"No {task} from {begin:%H:%M} to {end:%H:%M}: the scheduled run uses the emulator"
        )


class RunLock:
    """The lock file at ``path``, taken and released by this process.

    A lock whose holder is no longer running (the PC lost power, the process was killed) is
    removed when the next run takes the lock.
    """

    def __init__(
        self,
        path: Path,
        report: Reporter | None = None,
        table: ProcessTable = processes,
        clock: Callable[[], datetime] = datetime.now,
    ) -> None:
        self.path = path
        self.report = Reporter() if report is None else report
        self.table = table
        self._clock = clock
        self.held: Holder | None = None

    def holder(self) -> Holder | None:
        """Return the holder named in the lock file, or ``None`` if there is no lock."""
        try:
            return Holder(**json.loads(self.path.read_text(encoding="utf-8")))
        except FileNotFoundError:
            return None
        except (OSError, ValueError, TypeError):
            return UNREADABLE

    def running_holder(self) -> Holder | None:
        """Return the holder if it still runs; the lock file is left as it is."""
        holder = self.holder()
        if holder is None or holder is UNREADABLE:
            return None
        return holder if self.table.is_running(holder.pid, holder.process_started) else None

    def acquire(self, trigger: str) -> None:
        """Take the lock for a run started by ``trigger``.

        Raises ``LockHeldError`` if another run holds it. A lock file that cannot be written
        (a broken data folder) does not stop the run: it goes on without the lock.
        """
        try:
            holder = self._take(trigger)
        except OSError:
            logger.warning("Run lock %s unavailable; running without it", self.path, exc_info=True)
            return
        if holder is not None:
            raise LockHeldError(f"Another run is in progress: {self._describe(holder)}")

    def acquire_for_schedule(
        self, trigger: str, take_over_at: datetime, sleep: Callable[[float], None] = time.sleep
    ) -> None:
        """Take the lock for the scheduled run, which must not miss the start time.

        While another run holds the lock, wait for it; if it still holds the lock at
        ``take_over_at``, stop it and take the lock. Never raises: the booking goes first.
        """
        try:
            self._wait_or_take_over(trigger, take_over_at, sleep)
        except OSError:
            logger.warning("Run lock %s unavailable; running without it", self.path, exc_info=True)

    def release(self) -> None:
        """Give the lock back, unless another run has taken it over meanwhile."""
        if self.held is None:
            return
        try:
            self._remove_if(self.held)
        except OSError:
            logger.warning("Could not remove the run lock %s", self.path, exc_info=True)
        else:
            logger.debug("Run lock released")
        self.held = None

    def _wait_or_take_over(
        self, trigger: str, take_over_at: datetime, sleep: Callable[[float], None]
    ) -> None:
        holder = self._take(trigger)
        if holder is None:
            return
        logger.info("Waiting for %s to finish", self._describe(holder))
        self.report(EventKind.LOCK_WAITING, **holder.fields())
        while self._clock() < take_over_at:
            sleep(_WAIT_STEP)
            holder = self._take(trigger)
            if holder is None:
                return
        self._take_over(holder, trigger, sleep)

    def _take(self, trigger: str) -> Holder | None:
        """Take the lock, clearing one whose holder is gone; return a running holder."""
        for _ in range(_ATTEMPTS):
            if self._create(trigger):
                return None
            holder = self.holder()
            if holder is None:  # released meanwhile
                continue
            if holder is not UNREADABLE and self.table.is_running(
                holder.pid, holder.process_started
            ):
                return holder
            logger.warning(
                "Removed the run lock of %s: it is no longer running", self._describe(holder)
            )
            self.report(EventKind.LOCK_CLEARED, **holder.fields())
            self._remove_if(holder)
        return self.holder() or UNREADABLE

    def _take_over(self, holder: Holder, trigger: str, sleep: Callable[[float], None]) -> None:
        """Stop the run ``holder`` and take its lock; take the lock even if it cannot be stopped."""
        logger.warning("Stopping %s to keep the scheduled run", self._describe(holder))
        self.report(EventKind.LOCK_TAKEN_OVER, **holder.fields())
        own_pid, _ = self.table.current()
        if holder is not UNREADABLE and holder.pid != own_pid:
            self._stop(holder, sleep)
        self._remove_if(holder)
        if self._take(trigger) is not None:
            self._create(trigger, replace=True)

    def _stop(self, holder: Holder, sleep: Callable[[float], None]) -> None:
        """Stop the process of ``holder`` and give it a moment to end."""
        try:
            # Checked right before stopping, so a later process with the same id is spared.
            if self.table.is_running(holder.pid, holder.process_started):
                self.table.stop(holder.pid)
        except OSError:
            logger.warning("Could not stop process %d", holder.pid, exc_info=True)
        for _ in range(round(_STOP_TIMEOUT / _STOP_STEP)):
            if not self.table.is_running(holder.pid, holder.process_started):
                return
            sleep(_STOP_STEP)
        logger.warning("%s is still running; taking its lock anyway", holder.describe())

    def _create(self, trigger: str, replace: bool = False) -> bool:
        """Write the lock for this process; ``False`` if a lock file exists.

        With ``replace`` an existing lock is overwritten.
        """
        pid, started = self.table.current()
        holder = Holder(pid, started, trigger, self._clock().isoformat(timespec="seconds"))
        self.path.parent.mkdir(parents=True, exist_ok=True)
        # Written aside, then linked in one step: the link fails if a lock exists, and
        # nobody ever reads a half-written lock.
        temp = self.path.with_name(f"{self.path.name}.{pid}.tmp")
        temp.write_text(json.dumps(asdict(holder)), encoding="utf-8")
        try:
            if replace:
                os.replace(temp, self.path)
            else:
                os.link(temp, self.path)
        except FileExistsError:
            return False
        finally:
            temp.unlink(missing_ok=True)
        self.held = holder
        logger.debug("Run lock taken: %s", holder.describe())
        return True

    def _remove_if(self, holder: Holder | None) -> None:
        """Delete the lock file if it still names ``holder``."""
        if holder is not None and self.holder() == holder:
            self.path.unlink(missing_ok=True)

    @staticmethod
    def _describe(holder: Holder | None) -> str:
        if holder is None or holder is UNREADABLE:
            return "unknown run"
        return holder.describe()
