"""The history database: every run, its slots, its steps and its log lines.

One SQLite file in the data folder holds the booking history and the activity log. Every run
writes to it, whoever started it (the scheduled task, a dry run, the command line); the app
only reads it. Times are local ISO strings, the same clock as the log files.
"""

from __future__ import annotations

import json
import logging
import sqlite3
import threading
import time
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Callable

from court_booker.config import DAYS_AHEAD
from court_booker.events import Event, EventKind
from court_booker.logging_setup import LOGGER_NAME

if TYPE_CHECKING:
    from court_booker.tickets import Ticket

logger = logging.getLogger(__name__)

BUSY_TIMEOUT = 5.0
"""Seconds to wait for another writer. The rounds write nothing (:meth:`History.hold`), so a
wait costs no booking; 0.5 s gave up at 06:00 with five machines writing (2026-11-24)."""

MIGRATIONS = (
    """
    CREATE TABLE runs (
        id INTEGER PRIMARY KEY,
        trigger TEXT NOT NULL,
        dry_run INTEGER NOT NULL,
        version TEXT NOT NULL,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        play_date TEXT,
        court TEXT,
        status TEXT NOT NULL,
        error TEXT
    );
    CREATE TABLE run_slots (
        id INTEGER PRIMARY KEY,
        run_id INTEGER NOT NULL REFERENCES runs (id),
        slot TEXT NOT NULL,
        ok INTEGER NOT NULL,
        reason TEXT,
        finished_at TEXT NOT NULL,
        seconds REAL NOT NULL,
        commands INTEGER NOT NULL
    );
    CREATE TABLE events (
        id INTEGER PRIMARY KEY,
        run_id INTEGER REFERENCES runs (id),
        time TEXT NOT NULL,
        category TEXT NOT NULL,
        kind TEXT NOT NULL,
        data TEXT NOT NULL
    );
    CREATE TABLE log_lines (
        id INTEGER PRIMARY KEY,
        run_id INTEGER REFERENCES runs (id),
        time TEXT NOT NULL,
        level TEXT NOT NULL,
        message TEXT NOT NULL
    );
    CREATE INDEX run_slots_by_run ON run_slots (run_id);
    CREATE INDEX events_by_run ON events (run_id);
    CREATE INDEX log_lines_by_run ON log_lines (run_id);
    """,
    # The MuMu instance a run booked with, since runs can book side by side (0.13.0).
    """
    ALTER TABLE runs ADD COLUMN device INTEGER;
    """,
    # The accounts' tickets as the app's history page showed them (court_booker.tickets).
    """
    CREATE TABLE tickets (
        code TEXT PRIMARY KEY,
        device INTEGER NOT NULL,
        utility TEXT NOT NULL,
        court TEXT NOT NULL,
        play_date TEXT NOT NULL,
        slot TEXT NOT NULL,
        status TEXT NOT NULL,
        status_text TEXT NOT NULL,
        created_at TEXT,
        seen_at TEXT NOT NULL,
        photo TEXT
    );
    CREATE INDEX tickets_by_day ON tickets (play_date);
    """,
    # The customers and their accounts (court_booker.customers); logins are in the vault.
    """
    CREATE TABLE customers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        note TEXT NOT NULL,
        created_at TEXT NOT NULL
    );
    CREATE TABLE accounts (
        id TEXT PRIMARY KEY,
        customer_id TEXT NOT NULL REFERENCES customers (id),
        label TEXT NOT NULL,
        created_at TEXT NOT NULL
    );
    CREATE INDEX accounts_by_customer ON accounts (customer_id);
    """,
    # Who speaks for a customer, often one person for a group, and how to reach them.
    """
    ALTER TABLE customers ADD COLUMN representative TEXT NOT NULL DEFAULT '';
    ALTER TABLE customers ADD COLUMN contact TEXT NOT NULL DEFAULT '';
    """,
    # Whose account a run booked with and a ticket is of: which account, and the names it had
    # then, for once it is removed. Empty on a machine without a chosen account.
    """
    ALTER TABLE runs ADD COLUMN account_id TEXT;
    ALTER TABLE runs ADD COLUMN customer TEXT;
    ALTER TABLE runs ADD COLUMN account TEXT;
    ALTER TABLE tickets ADD COLUMN account_id TEXT;
    ALTER TABLE tickets ADD COLUMN customer TEXT;
    ALTER TABLE tickets ADD COLUMN account TEXT;
    """,
    # 7: when the ticket's picture was sent to its customer (the management marks it).
    """
    ALTER TABLE tickets ADD COLUMN sent_at TEXT;
    """,
    # 8: the money (court_booker.money): a charge per ticket a customer's account booked, kept
    # once the ticket is gone; the prices by sport; a customer booked for free.
    """
    CREATE TABLE charges (
        code TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        customer TEXT,
        account TEXT,
        utility TEXT NOT NULL,
        court TEXT NOT NULL,
        play_date TEXT NOT NULL,
        slot TEXT NOT NULL,
        cancelled INTEGER NOT NULL DEFAULT 0,
        amount INTEGER,
        paid_at TEXT,
        created_at TEXT NOT NULL
    );
    CREATE INDEX charges_by_play_date ON charges (play_date);
    CREATE TABLE prices (
        sport TEXT PRIMARY KEY,
        normal INTEGER NOT NULL,
        golden INTEGER NOT NULL
    );
    CREATE TABLE money_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    ALTER TABLE customers ADD COLUMN free INTEGER NOT NULL DEFAULT 0;
    """,
    # 9: what each customer asks to book (court_booker.requests): a court, slots, the days of
    # the week, and the machine that books it.
    """
    CREATE TABLE requests (
        id TEXT PRIMARY KEY,
        customer_id TEXT NOT NULL REFERENCES customers (id),
        subdivision TEXT NOT NULL,
        sport TEXT NOT NULL,
        court TEXT NOT NULL,
        slots TEXT NOT NULL,
        days TEXT NOT NULL,
        machine INTEGER,
        active INTEGER NOT NULL DEFAULT 1,
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
    );
    CREATE INDEX requests_by_customer ON requests (customer_id);
    """,
    # 10: the requests went with their section (1.2.1); none was kept.
    """
    DROP TABLE requests;
    """,
    # 11: the money went with its section (1.2.1): the charges, the prices and its settings; a
    # customer's ``free`` stays, read by nothing (SQLite 3.31 of Python 3.9 cannot drop a column).
    """
    DROP TABLE charges;
    DROP TABLE prices;
    DROP TABLE money_settings;
    """,
    # 12: when the user took the ticket off the list (a cancelled one); unread since a month
    # shows each of its tickets.
    """
    ALTER TABLE tickets ADD COLUMN hidden_at TEXT;
    """,
    # 13: the tickets are kept the month after their day of play, each status a read saw them
    # take with when (``status_from`` NULL the first time): booked, played, cancelled by hand
    # or for rain (court_booker.history.History.save_tickets).
    """
    CREATE TABLE ticket_changes (
        id INTEGER PRIMARY KEY,
        code TEXT NOT NULL,
        status_from TEXT,
        status_to TEXT NOT NULL,
        status_text TEXT NOT NULL,
        seen_at TEXT NOT NULL
    );
    CREATE INDEX ticket_changes_by_code ON ticket_changes (code);
    CREATE INDEX tickets_by_account ON tickets (account_id, play_date);
    INSERT INTO ticket_changes (code, status_from, status_to, status_text, seen_at)
        SELECT code, NULL, status, status_text, seen_at FROM tickets;
    """,
    # 14: the account a quota read took off a machine, with why, kept until the machine is
    # given an account or let go of by hand (court_booker.customers.CustomerBook.release).
    """
    CREATE TABLE releases (
        device INTEGER PRIMARY KEY,
        account_id TEXT NOT NULL,
        customer TEXT NOT NULL,
        account TEXT NOT NULL,
        utility TEXT NOT NULL,
        month TEXT NOT NULL,
        lock TEXT NOT NULL,
        released_at TEXT NOT NULL
    );
    """,
    # 15: the account whose saved login the app refused, kept until it is saved again
    # (court_booker.refusals); its login is never typed in again until then.
    """
    CREATE TABLE refused_logins (
        account_id TEXT PRIMARY KEY,
        refused_at TEXT NOT NULL
    );
    """,
)
"""Schema changes in order; ``PRAGMA user_version`` counts the ones applied."""

SCHEMA_VERSION = len(MIGRATIONS)


def migrate(connection: sqlite3.Connection) -> int:
    """Apply the missing schema changes and return the schema version.

    A database written by a newer version is left as it is: its changes only add tables
    and columns, so older code can still write to it.
    """
    version = connection.execute("PRAGMA user_version").fetchone()[0]
    for number, script in enumerate(MIGRATIONS[version:], start=version + 1):
        connection.executescript(f"BEGIN;\n{script}\nPRAGMA user_version = {number};\nCOMMIT;")
        logger.debug("History database schema %d applied", number)
    return max(version, SCHEMA_VERSION)


def connect(path: Path) -> sqlite3.Connection:
    """Open the database at ``path``, creating and migrating it as needed.

    Write-ahead logging lets the app read while a run writes, and without a disk flush on
    every commit a write takes well under a millisecond.
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    # Log lines also come from the thread that runs device calls (court_booker.watchdog).
    connection = sqlite3.connect(path, timeout=BUSY_TIMEOUT, check_same_thread=False)
    try:
        connection.execute("PRAGMA journal_mode = WAL")
        connection.execute("PRAGMA synchronous = NORMAL")
        connection.execute("PRAGMA foreign_keys = ON")
        migrate(connection)
    except sqlite3.Error:
        connection.close()
        raise
    return connection


def open_history(path: Path) -> History | None:
    """Open the history database at ``path`` and keep the package's log lines in it.

    Returns ``None`` if it cannot be opened: a run still books, it is only not recorded.
    """
    try:
        history = History(connect(path))
    except (OSError, sqlite3.Error):
        logger.warning("History database %s unavailable; run not recorded", path, exc_info=True)
        return None
    logger.debug("History in %s", path)
    logging.getLogger(LOGGER_NAME).addHandler(history.handler)
    return history


def close_history(history: History) -> None:
    """Stop keeping log lines and close the database opened by :func:`open_history`."""
    logging.getLogger(LOGGER_NAME).removeHandler(history.handler)
    history.close()


def _stamp(moment: datetime) -> str:
    return moment.isoformat(timespec="milliseconds")


_SLOT_KINDS = frozenset({EventKind.SLOT_STARTED, EventKind.SLOT_BOOKED})
_SETUP_KINDS = frozenset({EventKind.SETUP_STARTED, EventKind.SETUP_ITEM, EventKind.SETUP_FINISHED})
_ACCOUNT_CHECKS_READ = 200
"""The newest account checks looked through for a machine's: a few a day on each machine."""


def category(event: Event) -> str:
    """Return the activity log filter of ``event``.

    One of ``step``, ``slot``, ``setup``, ``settings``, ``schedule`` or ``error``.
    """
    if event.kind in (
        EventKind.SLOT_FAILED,
        EventKind.TICKET_NOT_CANCELLED,
        EventKind.QUOTA_NOT_READ,
    ):
        return "error"
    if event.kind is EventKind.RUN_FINISHED and event.data.get("error"):
        return "error"
    if event.kind in _SETUP_KINDS:
        return "setup"
    if event.kind is EventKind.SETTINGS_SAVED:
        return "settings"
    if event.kind in (EventKind.SCHEDULE_ENABLED, EventKind.SCHEDULE_DISABLED):
        return "schedule"
    return "slot" if event.kind in _SLOT_KINDS else "step"


@dataclass(frozen=True)
class Holder:
    """Whose account a run books with, with the names it has now."""

    account_id: str
    customer: str
    account: str
    """The account's name, else its phone number with the middle hidden."""


class History:
    """Write the runs of this process to the history database; an event sink.

    Writing must never cost a booking: while held (:meth:`hold`, from the warm-up to the end
    of the rounds) writes wait in memory, and after the first database error, history stops
    for the rest of the process and the error is logged once.
    """

    def __init__(self, connection: sqlite3.Connection) -> None:
        self.connection = connection
        self.run_id: int | None = None
        self.holder: Holder | None = None
        self.failed = False
        self.writes = 0
        self.seconds = 0.0
        self._held: list[Callable[[sqlite3.Connection], None]] | None = None
        """The writes kept while held, in order; ``None`` when not held."""
        self._lock = threading.Lock()
        """One write at a time: events come from the run, log lines from any thread."""
        # Added to a logger by the caller, so that logger's lines are kept with the run.
        self.handler = HistoryHandler(self)

    def emit(self, event: Event) -> None:
        """Record ``event`` in the run tables and as a step of the activity log."""

        def write(db: sqlite3.Connection) -> None:
            self._record_run(db, event)
            db.execute(
                "INSERT INTO events (run_id, time, category, kind, data) VALUES (?, ?, ?, ?, ?)",
                (
                    self.run_id,
                    _stamp(event.time),
                    category(event),
                    event.kind.value,
                    json.dumps(event.data, ensure_ascii=False),
                ),
            )

        self._write(write)

    def set_holder(self, holder: Holder) -> None:
        """Record whose account this run books with, for it and the tickets it reads."""
        self.holder = holder
        self._write(
            lambda db: db.execute(
                "UPDATE runs SET account_id = ?, customer = ?, account = ? WHERE id = ?",
                (holder.account_id, holder.customer, holder.account, self.run_id),
            )
        )

    def interrupt_stale_runs(self) -> None:
        """Mark runs left ``running`` by a process that is gone as ``interrupted``.

        Call it while holding the run lock, when no other run can be going on.
        """
        counts: list[int] = []

        def write(db: sqlite3.Connection) -> None:
            cursor = db.execute(
                "UPDATE runs SET status = 'interrupted' WHERE status = 'running' AND id IS NOT ?",
                (self.run_id,),
            )
            counts.append(cursor.rowcount)

        self._write(write)
        if counts and counts[0]:
            logger.info("Marked %d run(s) left running as interrupted", counts[0])

    def add_log_lines(self, lines: list[tuple[str, str, str]]) -> None:
        """Store log lines given as ``(time, level, message)`` with the current run."""
        run_id = self.run_id
        self._write(
            lambda db: db.executemany(
                "INSERT INTO log_lines (run_id, time, level, message) VALUES (?, ?, ?, ?)",
                [(run_id, *line) for line in lines],
            )
        )

    def other_runs_going(self) -> bool:
        """Return whether another run is still recorded as running.

        A database that cannot be read tells of none.
        """
        with self._lock:
            try:
                row = self.connection.execute(
                    "SELECT 1 FROM runs WHERE status = 'running' AND id IS NOT ? LIMIT 1",
                    (self.run_id,),
                ).fetchone()
            except sqlite3.Error:
                return False
        return row is not None

    def last_account(self, device: int) -> str | None:
        """Return the masked phone number last seen logged in on MuMu instance ``device``.

        A run's checks name the machine in the run, a task's (a quota read or a cancel, which
        may log another account in on the check machine) in the event itself, so a run near
        the start never takes an account a task left logged in for the machine's own.
        """
        with self._lock:
            try:
                rows = self.connection.execute(
                    "SELECT events.data, runs.device FROM events"
                    " LEFT JOIN runs ON runs.id = events.run_id"
                    " WHERE events.kind = ? ORDER BY events.id DESC LIMIT ?",
                    (EventKind.ACCOUNT_CHECKED.value, _ACCOUNT_CHECKS_READ),
                ).fetchall()
                for data, run_device in rows:
                    checked = json.loads(data)
                    if (run_device if run_device is not None else checked.get("device")) == device:
                        return checked.get("phone")
                return None
            except (sqlite3.Error, ValueError):
                return None

    def save_tickets(
        self, device: int, tickets: Sequence[Ticket], photos: Mapping[str, str], seen_at: datetime
    ) -> None:
        """Record ``tickets`` as MuMu instance ``device`` showed them at ``seen_at``.

        A ticket recorded before takes its new status; one without a new picture in
        ``photos`` (booking code to file name) keeps the one it has, and its account's holder
        while this run knows of none. A ticket first seen, or seen with another status, adds a
        line to ``ticket_changes``: the ledger of what became of each ticket, and when.
        """
        holder = self.holder
        names = (
            (None, None, None)
            if holder is None
            else (holder.account_id, holder.customer, holder.account)
        )
        rows = [
            (
                ticket.code,
                device,
                ticket.utility,
                ticket.court,
                ticket.play_date,
                ticket.slot,
                ticket.status,
                ticket.status_text,
                ticket.created_at,
                _stamp(seen_at),
                photos.get(ticket.code),
                *names,
            )
            for ticket in tickets
        ]
        stamp = _stamp(seen_at)

        def write(db: sqlite3.Connection) -> None:
            changes = []
            for ticket in tickets:
                row = db.execute(
                    "SELECT status FROM tickets WHERE code = ?", (ticket.code,)
                ).fetchone()
                before = None if row is None else row[0]
                if before != ticket.status:
                    changes.append((ticket.code, before, ticket.status, ticket.status_text, stamp))
            db.executemany(
                "INSERT INTO ticket_changes (code, status_from, status_to, status_text, seen_at)"
                " VALUES (?, ?, ?, ?, ?)",
                changes,
            )
            db.executemany(
                "INSERT INTO tickets (code, device, utility, court, play_date, slot, status,"
                " status_text, created_at, seen_at, photo, account_id, customer, account)"
                " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
                " ON CONFLICT (code) DO UPDATE SET device = excluded.device,"
                " utility = excluded.utility, court = excluded.court,"
                " play_date = excluded.play_date, slot = excluded.slot,"
                " status = excluded.status, status_text = excluded.status_text,"
                " created_at = excluded.created_at, seen_at = excluded.seen_at,"
                " photo = COALESCE(excluded.photo, tickets.photo),"
                " account_id = COALESCE(excluded.account_id, tickets.account_id),"
                " customer = COALESCE(excluded.customer, tickets.customer),"
                " account = COALESCE(excluded.account, tickets.account)",
                rows,
            )

        self._write(write)

    def seen_on(self, device: int) -> Callable[[Sequence[Ticket]], None]:
        """Return what records the cards a read of MuMu instance ``device``'s history page saw.

        A quota read sees each ticket of the month in the app, its status changed by hand or by
        the management (cancelled) too; recorded, the tickets list shows it as the app does. It
        raises when the database failed, as the read is then not whole
        (:func:`court_booker.quota.record`).
        """

        def seen(tickets: Sequence[Ticket]) -> None:
            self.save_tickets(device, tickets, {}, datetime.now())
            if self.failed:
                raise sqlite3.Error("The history database failed")

        return seen

    def known_codes(self, account_id: str) -> Callable[[date], list[str]]:
        """Return what gives the codes of ``account_id``'s tickets booked from a day on.

        Those a read of its history page back to that day must show again
        (:func:`court_booker.quota.checked`); a ticket without its booking time is taken when
        its day of play is past the latest it could have been booked on that day.
        """

        def codes(since: date) -> list[str]:
            latest = (since + timedelta(days=DAYS_AHEAD)).isoformat()
            with self._lock:
                rows = self.connection.execute(
                    "SELECT code FROM tickets WHERE account_id = ? AND (created_at >= ?"
                    " OR (created_at IS NULL AND play_date > ?))",
                    (account_id, since.isoformat(), latest),
                ).fetchall()
            return [code for (code,) in rows]

        return codes

    def hold(self) -> None:
        """Keep every write in memory until :meth:`release`.

        Machines booking at once wait for each other to write: at 06:00 on 2026-11-24 five
        lost 0.24-0.8 s to it in their first second, and two turned history off. Held, the
        rounds never touch the database. Holding again changes nothing.
        """
        with self._lock:
            if self._held is None:
                self._held = []

    def release(self) -> None:
        """Write what was held, in one transaction, and write at once again from now on."""
        with self._lock:
            held, self._held = self._held, None
        if not held:
            return
        started = time.perf_counter()

        def write(db: sqlite3.Connection) -> None:
            for each in held:
                each(db)

        self._write(write)
        logger.debug(
            "History: %d writes held during the rounds, stored in %.1f ms",
            len(held),
            (time.perf_counter() - started) * 1000,
        )

    def close(self) -> None:
        """Store the held writes and log lines and close the database, logging what writing
        cost.

        Remove :attr:`handler` from its logger first.
        """
        self.release()
        logger.debug("History: %d writes in %.1f ms", self.writes, self.seconds * 1000)
        self.handler.close()
        self.connection.close()

    def _write(self, write: Callable[[sqlite3.Connection], None]) -> None:
        """Run ``write`` in one transaction, unless an earlier write failed; keep it while held."""
        error: sqlite3.Error | None = None
        with self._lock:
            if self.failed:
                return
            if self._held is not None:
                self._held.append(write)
                return
            started = time.perf_counter()
            try:
                with self.connection:
                    write(self.connection)
            except sqlite3.Error as exc:
                self.failed, error = True, exc
            finally:
                self.writes += 1
                self.seconds += time.perf_counter() - started
        if error is not None:
            # Outside the lock: the handler gets this line back and calls this method again.
            logger.warning("History database failed; history is off for this run", exc_info=error)

    def _record_run(self, db: sqlite3.Connection, event: Event) -> None:
        kind, data, stamp = event.kind, event.data, _stamp(event.time)
        if kind is EventKind.RUN_STARTED:
            cursor = db.execute(
                "INSERT INTO runs (trigger, dry_run, version, started_at, status, device)"
                " VALUES (?, ?, ?, ?, 'running', ?)",
                (data["trigger"], data["dry_run"], data["version"], stamp, data.get("device")),
            )
            self.run_id = cursor.lastrowid
        elif self.run_id is None:
            return
        elif kind is EventKind.BOOKING_STARTED:
            db.execute(
                "UPDATE runs SET play_date = ?, court = ? WHERE id = ?",
                (data["date"], data.get("court"), self.run_id),
            )
        elif kind in (EventKind.SLOT_BOOKED, EventKind.SLOT_FAILED):
            db.execute(
                "INSERT INTO run_slots (run_id, slot, ok, reason, finished_at, seconds, commands)"
                " VALUES (?, ?, ?, ?, ?, ?, ?)",
                (
                    self.run_id,
                    data["slot"],
                    kind is EventKind.SLOT_BOOKED,
                    data.get("reason"),
                    stamp,
                    data["seconds"],
                    data["commands"],
                ),
            )
            # The court the app booked, as it named it, in place of the configured one.
            if kind is EventKind.SLOT_BOOKED and data.get("shown_court"):
                db.execute(
                    "UPDATE runs SET court = ? WHERE id = ?", (data["shown_court"], self.run_id)
                )
        elif kind is EventKind.RUN_FINISHED:
            db.execute(
                "UPDATE runs SET finished_at = ?, status = ?, error = ? WHERE id = ?",
                (stamp, data["status"], data.get("error"), self.run_id),
            )


class HistoryHandler(logging.Handler):
    """Copy log records into ``log_lines``, the technical layer of the activity log.

    Lines logged before the run starts (the version, the Python in use) are held back and
    stored with the run once it starts; if no run starts, they are stored without one when
    the handler closes.
    """

    def __init__(self, history: History) -> None:
        super().__init__(logging.DEBUG)
        self.history = history
        self.setFormatter(logging.Formatter("%(message)s"))
        self._held: list[tuple[str, str, str]] = []

    def emit(self, record: logging.LogRecord) -> None:
        try:
            moment = datetime.fromtimestamp(record.created)
            self._held.append((_stamp(moment), record.levelname, self.format(record)))
            if self.history.run_id is not None:
                self.flush()
        except Exception:  # a logging handler must not raise into the booking code
            self.handleError(record)

    def flush(self) -> None:
        """Store the held lines."""
        if self._held:
            lines, self._held = self._held, []
            self.history.add_log_lines(lines)

    def close(self) -> None:
        self.flush()
        super().close()
