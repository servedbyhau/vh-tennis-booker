"""Read the history back for the app: runs, their slots, steps and log lines.

Runs write the database (:mod:`court_booker.history`); the app only reads it, through a
read-only connection, so a page can never change a run's record.
"""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from court_booker.events import EventKind
from court_booker.history import SCHEMA_VERSION, connect

DEFAULT_LIMIT = 50
DEFAULT_TICKETS = 500


def _holder_columns(table: str) -> str:
    """Return the columns that name whose account a row of ``table`` is of.

    The names of today, so a customer or account that takes another name shows under it;
    those of then once it is removed.
    """
    return f"""
    COALESCE(
        (SELECT customers.name FROM accounts
         JOIN customers ON customers.id = accounts.customer_id
         WHERE accounts.id = {table}.account_id), {table}.customer) AS customer,
    COALESCE(
        (SELECT NULLIF(accounts.label, '') FROM accounts
         WHERE accounts.id = {table}.account_id), {table}.account) AS account
"""


_RUN_COLUMNS = f"""
    runs.id, runs.trigger, runs.dry_run, runs.version, runs.started_at, runs.finished_at,
    runs.play_date, runs.court, runs.status, runs.error, runs.device,
    (SELECT COUNT(*) FROM run_slots WHERE run_slots.run_id = runs.id AND run_slots.ok) AS booked,
    (SELECT COUNT(*) FROM run_slots WHERE run_slots.run_id = runs.id) AS total,
    {_holder_columns("runs")}
"""

_RUN_DAY = "substr(runs.started_at, 1, 10)"
"""The day a run started; ``started_at`` is local time, ``YYYY-MM-DDTHH:MM:SS.mmm``."""


def open_read_only(path: Path) -> sqlite3.Connection:
    """Open the history at ``path`` for reading; rows come back as ``sqlite3.Row``.

    A missing database is created first (empty, migrated), so a new install reads no runs
    instead of failing, and an older one is migrated first, so the queries find every
    column. The connection may be used from another thread than the one that opened it (the
    backend's worker threads); it only reads.
    """
    if not path.exists():
        connect(path).close()
    connection = _read_only(path)
    if connection.execute("PRAGMA user_version").fetchone()[0] < SCHEMA_VERSION:
        connection.close()
        connect(path).close()
        connection = _read_only(path)
    connection.row_factory = sqlite3.Row
    return connection


def _read_only(path: Path) -> sqlite3.Connection:
    return sqlite3.connect(f"{path.resolve().as_uri()}?mode=ro", uri=True, check_same_thread=False)


def list_runs(
    db: sqlite3.Connection,
    *,
    month: str | None = None,
    trigger: str | None = None,
    dry_run: bool | None = None,
    before: int | None = None,
    days: int | None = None,
    limit: int = DEFAULT_LIMIT,
) -> list[dict[str, Any]]:
    """Return runs newest first, each with its slots and its count of booked and all slots.

    ``month`` (``YYYY-MM``) keeps runs whose play date falls in it; ``dry_run`` keeps dry
    runs or real ones (a scheduled run can be a dry run too); ``before`` (a run id) returns
    the page after the one that ended with that run. ``days`` keeps every run of the newest
    ``days`` days the other filters leave runs on, by the day a run started.
    """
    where, params = [], []
    if month:
        where.append("runs.play_date LIKE ?")
        params.append(f"{month}-%")
    if trigger:
        where.append("runs.trigger = ?")
        params.append(trigger)
    if dry_run is not None:
        where.append("runs.dry_run = ?")
        params.append(int(dry_run))
    if before is not None:
        where.append("runs.id < ?")
        params.append(before)
    if days is not None:
        # The days are counted among the runs the other filters keep, so none comes up empty.
        kept = f" WHERE {' AND '.join(where)}" if where else ""
        where.append(
            f"{_RUN_DAY} IN (SELECT DISTINCT {_RUN_DAY} FROM runs{kept} ORDER BY 1 DESC LIMIT ?)"
        )
        params.extend([*params, days])
    condition = f" WHERE {' AND '.join(where)}" if where else ""
    rows = db.execute(
        f"SELECT {_RUN_COLUMNS} FROM runs{condition} ORDER BY runs.id DESC LIMIT ?",
        [*params, limit],
    )
    runs = [_run(row) for row in rows]
    _add_slots(db, runs)
    return runs


def runs_since(db: sqlite3.Connection, since: str, devices: Sequence[int]) -> list[dict[str, Any]]:
    """Return the newest real run of each machine in ``devices`` started at ``since`` or later.

    They come in the order of ``devices``, each with its slots, as :func:`list_runs` gives them,
    and with ``tickets``: the codes and pictures of the tickets booked for its play date and
    slots on that machine, by slot.
    """
    if not devices:
        return []
    marks = ", ".join("?" * len(devices))
    rows = db.execute(
        f"SELECT {_RUN_COLUMNS} FROM runs WHERE runs.started_at >= ? AND NOT runs.dry_run"
        f" AND runs.device IN ({marks}) ORDER BY runs.id",
        [since, *devices],
    )
    newest = {run["device"]: run for run in map(_run, rows)}
    runs = [newest[device] for device in devices if device in newest]
    _add_slots(db, runs)
    for run in runs:
        run["tickets"] = {}
        for row in db.execute(
            "SELECT code, slot, photo FROM tickets WHERE device = ? AND play_date = ?"
            " AND status != 'cancelled' ORDER BY seen_at",
            (run["device"], run["play_date"]),
        ):
            run["tickets"][row["slot"]] = {"code": row["code"], "photo": row["photo"]}
    return runs


def get_run(db: sqlite3.Connection, run_id: int) -> dict[str, Any] | None:
    """Return one run with its slots, its steps and its log lines; ``None`` if unknown."""
    row = db.execute(f"SELECT {_RUN_COLUMNS} FROM runs WHERE runs.id = ?", (run_id,)).fetchone()
    if row is None:
        return None
    run = _run(row)
    _add_slots(db, [run])
    run["steps"] = [
        _event(event)
        for event in db.execute(
            "SELECT id, run_id, time, category, kind, data FROM events"
            " WHERE run_id = ? ORDER BY id",
            (run_id,),
        )
    ]
    run["log_lines"] = [
        dict(line)
        for line in db.execute(
            "SELECT id, time, level, message FROM log_lines WHERE run_id = ? ORDER BY id",
            (run_id,),
        )
    ]
    return run


def list_months(db: sqlite3.Connection) -> list[dict[str, Any]]:
    """Return each month with real bookings, newest first: its runs and its booked slots.

    Months follow the play date; dry runs and runs that never reached a date are left out.
    """
    rows = db.execute(
        "SELECT substr(runs.play_date, 1, 7) AS month, COUNT(DISTINCT runs.id) AS runs,"
        " COALESCE(SUM(run_slots.ok), 0) AS booked"
        " FROM runs LEFT JOIN run_slots ON run_slots.run_id = runs.id"
        " WHERE runs.play_date IS NOT NULL AND NOT runs.dry_run"
        " GROUP BY month ORDER BY month DESC"
    )
    return [dict(row) for row in rows]


def list_events(
    db: sqlite3.Connection,
    *,
    category: str | None = None,
    before: int | None = None,
    limit: int = DEFAULT_LIMIT,
) -> list[dict[str, Any]]:
    """Return activity log steps newest first, of runs and of the app (``run_id`` empty).

    ``category`` keeps one filter (``step``, ``slot``, ``setup``, ``error``...); ``before``
    (a step id) returns the page after the one that ended with that step.
    """
    where, params = [], []
    if category:
        where.append("category = ?")
        params.append(category)
    if before is not None:
        where.append("id < ?")
        params.append(before)
    condition = f" WHERE {' AND '.join(where)}" if where else ""
    rows = db.execute(
        f"SELECT id, run_id, time, category, kind, data FROM events{condition}"
        " ORDER BY id DESC LIMIT ?",
        [*params, limit],
    )
    return [_event(row) for row in rows]


def events_after(db: sqlite3.Connection, after: int, limit: int = 500) -> list[dict[str, Any]]:
    """Return the activity log steps written after step ``after``, oldest first."""
    rows = db.execute(
        "SELECT id, run_id, time, category, kind, data FROM events WHERE id > ?"
        " ORDER BY id LIMIT ?",
        (after, limit),
    )
    return [_event(row) for row in rows]


def last_event_id(db: sqlite3.Connection) -> int:
    """Return the id of the newest step, or 0 without any."""
    return db.execute("SELECT COALESCE(MAX(id), 0) FROM events").fetchone()[0]


def account_subdivisions(db: sqlite3.Connection) -> list[dict[str, Any]]:
    """Return the subdivision each MuMu instance's account last told, and when.

    One entry per instance (``device``, its ``mumu_index``), newest first; a run tells it
    from the apartment code on the home screen.
    """
    rows = db.execute(
        """SELECT runs.device, events.time, events.data FROM events
        JOIN runs ON runs.id = events.run_id
        WHERE events.kind = 'account_subdivision' ORDER BY events.id DESC"""
    ).fetchall()
    found: dict[Any, dict[str, Any]] = {}
    for row in rows:
        if row["device"] not in found:
            subdivision = json.loads(row["data"]).get("subdivision")
            found[row["device"]] = {
                "device": row["device"],
                "subdivision": subdivision,
                "seen_at": row["time"],
            }
    return list(found.values())


_TICKET_COLUMNS = f"""
    code, device, utility, court, play_date, slot, status, status_text, created_at, seen_at,
    photo, account_id, sent_at, {_holder_columns("tickets")}
"""


def list_tickets(
    db: sqlite3.Connection,
    *,
    since: str | None = None,
    month: str | None = None,
    limit: int = DEFAULT_TICKETS,
) -> list[dict[str, Any]]:
    """Return every machine's tickets, the latest day of play first, by slot within a day.

    ``since`` (``YYYY-MM-DD``) keeps the tickets played that day or later, ``month``
    (``YYYY-MM``) those played in that month; one the user took off the list
    (:func:`hide_ticket`) is left out.
    """
    # ISO days sort as text: a month's run from its "-01" to its "-31" or before.
    first, last = (f"{month}-01", f"{month}-31") if month else ("", "9")
    rows = db.execute(
        f"SELECT {_TICKET_COLUMNS} FROM tickets"
        " WHERE play_date >= ? AND play_date BETWEEN ? AND ? AND hidden_at IS NULL"
        " ORDER BY play_date DESC, slot, device, code LIMIT ?",
        (since or "", first, last, limit),
    )
    return [dict(row) for row in rows]


def get_ticket(db: sqlite3.Connection, code: str) -> dict[str, Any] | None:
    """Return ticket ``code`` as :func:`list_tickets` lists it, ``None`` if not recorded."""
    row = db.execute(f"SELECT {_TICKET_COLUMNS} FROM tickets WHERE code = ?", (code,)).fetchone()
    return None if row is None else dict(row)


def mark_sent(db: sqlite3.Connection, code: str, at: str | None) -> bool:
    """Record ticket ``code`` as sent to its customer at ``at``, or not sent with ``None``.

    Returns whether the ticket is recorded.
    """
    with db:
        cursor = db.execute("UPDATE tickets SET sent_at = ? WHERE code = ?", (at, code))
    return cursor.rowcount > 0


def hide_ticket(db: sqlite3.Connection, code: str, at: str) -> bool:
    """Take ticket ``code`` off the list at ``at``; the app still has it as it was.

    A later read of the app keeps it off. Returns whether the ticket is recorded.
    """
    with db:
        cursor = db.execute(
            "UPDATE tickets SET hidden_at = COALESCE(hidden_at, ?) WHERE code = ?", (at, code)
        )
    return cursor.rowcount > 0


def ticket_photo(db: sqlite3.Connection, code: str) -> str | None:
    """Return the file name of the picture of ticket ``code``, if it has one."""
    row = db.execute("SELECT photo FROM tickets WHERE code = ?", (code,)).fetchone()
    return None if row is None else row["photo"]


def task_outcomes(
    db: sqlite3.Connection, since: str, done: EventKind, failed: EventKind, key: str
) -> dict[str, tuple[str, str | None]]:
    """Return how each job of a task ended, by the field ``key`` of its events from ``since`` on.

    ``("done", None)`` once a ``done`` event names it, ``("failed", reason)`` once a ``failed``
    one does and no ``done`` one came after; a job not named is not in the answer. ``since`` is
    when the task started, as an event's time (``YYYY-MM-DDTHH:MM:SS``).
    """
    found: dict[str, tuple[str, str | None]] = {}
    rows = db.execute(
        "SELECT kind, data FROM events WHERE time >= ? AND kind IN (?, ?) ORDER BY id",
        (since, done.value, failed.value),
    )
    for kind, data in rows:
        try:
            fields = json.loads(data)
        except ValueError:
            continue
        name = fields.get(key)
        if not isinstance(name, str):
            continue
        if kind == done.value:
            found[name] = ("done", None)
        else:
            reason = fields.get("reason")
            found[name] = ("failed", reason if isinstance(reason, str) else None)
    return found


def quota_readings(db: sqlite3.Connection, since: str) -> dict[str, list[dict[str, Any]]]:
    """Return the newest quota read of each account, utility and month from ``since`` on.

    ``since`` is a month, ``YYYY-MM``; the app picks the month of the next booking, which may
    be the next one. From the ``quota_read`` events of the runs that knew whose account they
    booked with (:mod:`court_booker.quota`), and of a cancel, outside any run, that names it;
    an event without its fields is left out, and ``sport`` and ``pending`` (the tickets counted
    that may still be cancelled) are ``None`` in those read before they were recorded.
    """
    newest: dict[tuple[str, str, str], dict[str, Any]] = {}
    rows = db.execute(
        "SELECT runs.account_id, events.time, events.data FROM events"
        " LEFT JOIN runs ON runs.id = events.run_id"
        " WHERE events.kind = ? ORDER BY events.id",
        (EventKind.QUOTA_READ.value,),
    )
    for account_id, read_at, data in rows:
        try:
            fields = json.loads(data)
        except ValueError:
            continue
        account_id = account_id or fields.get("account_id")
        if not isinstance(account_id, str):
            continue
        utility, month = fields.get("utility"), fields.get("month")
        used, limit, sport = fields.get("used"), fields.get("month_limit"), fields.get("sport")
        if not isinstance(utility, str) or not isinstance(month, str) or month < since:
            continue
        if not isinstance(used, int) or not isinstance(limit, int):
            continue
        reading = {"utility": utility, "month": month, "used": used, "month_limit": limit}
        sport = sport if isinstance(sport, str) else None
        pending = fields.get("pending")
        reading["pending"] = pending if isinstance(pending, int) else None
        newest[(account_id, utility, month)] = {**reading, "sport": sport, "read_at": read_at}
    found: dict[str, list[dict[str, Any]]] = {}
    for (account_id, _, _), reading in newest.items():
        found.setdefault(account_id, []).append(reading)
    return found


def _add_slots(db: sqlite3.Connection, runs: list[dict[str, Any]]) -> None:
    """Give each run its slots in the order they were tried, with one query for all."""
    by_id = {run["id"]: run for run in runs}
    for run in runs:
        run["slots"] = []
    if not by_id:
        return
    marks = ", ".join("?" * len(by_id))
    for row in db.execute(
        "SELECT run_id, slot, ok, reason, finished_at, seconds, commands FROM run_slots"
        f" WHERE run_id IN ({marks}) ORDER BY id",
        list(by_id),
    ):
        slot = _slot(row)
        by_id[slot.pop("run_id")]["slots"].append(slot)


def _run(row: sqlite3.Row) -> dict[str, Any]:
    run = dict(row)
    run["dry_run"] = bool(run["dry_run"])
    return run


def _slot(row: sqlite3.Row) -> dict[str, Any]:
    slot = dict(row)
    slot["ok"] = bool(slot["ok"])
    return slot


def _event(row: sqlite3.Row) -> dict[str, Any]:
    event = dict(row)
    event["data"] = json.loads(event["data"])
    return event


def account_reads(db: sqlite3.Connection) -> dict[str, dict[str, str | None]]:
    """Return when each account's quota was last read whole, and the read that failed after it.

    ``read_at`` from the newest ``quota_read`` naming it (a run's by the account it booked
    with), ``not_read_at`` and ``not_read_reason`` from a ``quota_not_read`` newer than that,
    else ``None``: a read that failed, so the counts shown are older than they look.
    """
    found: dict[str, dict[str, str | None]] = {}
    rows = db.execute(
        "SELECT events.kind, runs.account_id, events.time, events.data FROM events"
        " LEFT JOIN runs ON runs.id = events.run_id"
        " WHERE events.kind IN (?, ?) ORDER BY events.id",
        (EventKind.QUOTA_READ.value, EventKind.QUOTA_NOT_READ.value),
    )
    for kind, run_account, time, data in rows:
        try:
            fields = json.loads(data)
        except ValueError:
            continue
        account_id = run_account or fields.get("account_id")
        if not isinstance(account_id, str):
            continue
        state = found.setdefault(
            account_id, {"read_at": None, "not_read_at": None, "not_read_reason": None}
        )
        if kind == EventKind.QUOTA_READ.value:
            state.update(read_at=time, not_read_at=None, not_read_reason=None)
        else:
            reason = fields.get("reason")
            state.update(
                not_read_at=time, not_read_reason=reason if isinstance(reason, str) else None
            )
    return found


def releases(db: sqlite3.Connection) -> list[dict[str, Any]]:
    """Return the accounts a quota read took off a machine that has had none since, by
    machine: whose it was, the utility and month it used up, how (``lock``) and when."""
    rows = db.execute(
        "SELECT device, account_id, customer, account, utility, month, lock, released_at"
        " FROM releases ORDER BY device"
    )
    columns = [column[0] for column in rows.description]
    return [dict(zip(columns, row)) for row in rows.fetchall()]


def month_tickets(db: sqlite3.Connection, account_id: str, month: str) -> list[dict[str, Any]]:
    """Return ``account_id``'s tickets played in ``month`` (``YYYY-MM``), by day and slot, each
    with the statuses its reads saw it take (``changes``, the first one first)."""
    rows = db.execute(
        "SELECT code, utility, court, play_date, slot, status, status_text, created_at, seen_at"
        " FROM tickets WHERE account_id = ? AND play_date >= ? AND play_date < ?"
        " ORDER BY play_date, slot, code",
        (account_id, f"{month}-01", f"{month}-32"),
    )
    columns = [column[0] for column in rows.description]
    tickets = [dict(zip(columns, row)) for row in rows.fetchall()]
    for ticket in tickets:
        ticket["changes"] = [
            {"status_from": before, "status": after, "status_text": text, "seen_at": seen}
            for before, after, text, seen in db.execute(
                "SELECT status_from, status_to, status_text, seen_at FROM ticket_changes"
                " WHERE code = ? ORDER BY id",
                (ticket["code"],),
            )
        ]
    return tickets
