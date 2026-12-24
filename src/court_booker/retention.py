"""How long the data folder keeps what it records: the words a year, the tickets' pictures a month.

The app shows a month at a time; what it records in words (the tickets and each status they
took, the runs with their slots, events and log lines) stays the 12 whole months before the
current one too, for looking back on, and is small. A ticket's picture is sent to its customer
before the day of play, so only those of the current month's tickets stay.
"""

from __future__ import annotations

import logging
import sqlite3
from datetime import date, timedelta

from court_booker.config import DAYS_AHEAD
from court_booker.history import connect
from court_booker.paths import DataFolder

logger = logging.getLogger(__name__)

KEPT_MONTHS = 12
"""The whole months before the current one whose words stay."""


def month_start(day: date) -> date:
    """Return the first day of ``day``'s month."""
    return day.replace(day=1)


def kept_since(today: date) -> date:
    """Return the first day whose words are kept: the first of the month a year before."""
    months = today.year * 12 + today.month - 1 - KEPT_MONTHS
    return date(months // 12, months % 12 + 1, 1)


def pictures_since(today: date) -> date:
    """Return the first day of play whose ticket keeps its picture: the first of this month."""
    return month_start(today)


def forget_expired(data: DataFolder, today: date) -> None:
    """Delete what is older than it is kept for; a failure only logs.

    The tickets played before :func:`kept_since` go with their statuses, and so do the runs
    started before it with their slots, events and log lines, and the events and log lines of no
    run. A ticket played before :func:`pictures_since` names no picture any more. A picture is
    taken on the day of the booking, :data:`~court_booker.config.DAYS_AHEAD` days before the day
    of play, so its own date tells when it expires, also one the database does not know of (a
    run that ended before it recorded its tickets).
    """
    try:
        if data.database.exists():
            connection = connect(data.database)
            try:
                with connection:
                    _forget_words(connection, kept_since(today).isoformat())
                    connection.execute(
                        "UPDATE tickets SET photo = NULL WHERE play_date < ?",
                        (pictures_since(today).isoformat(),),
                    )
            finally:
                connection.close()
        oldest = pictures_since(today) - timedelta(days=DAYS_AHEAD)
        for photo in data.tickets.glob("*.png"):
            if date.fromtimestamp(photo.stat().st_mtime) < oldest:
                photo.unlink(missing_ok=True)
    except (sqlite3.Error, OSError):
        logger.warning("Could not delete the expired data", exc_info=True)


def _forget_words(connection: sqlite3.Connection, since: str) -> None:
    """Delete the tickets played and the runs started before ``since`` (``YYYY-MM-DD``).

    The times are local ISO stamps, so one of ``since`` itself ("2025-12-01T06:00") sorts after
    it and stays.
    """
    old = (since,)
    connection.execute(
        "DELETE FROM ticket_changes WHERE code IN (SELECT code FROM tickets WHERE play_date < ?)",
        old,
    )
    connection.execute("DELETE FROM tickets WHERE play_date < ?", old)
    runs = "SELECT id FROM runs WHERE started_at < ?"
    for table in ("run_slots", "events", "log_lines"):
        connection.execute(f"DELETE FROM {table} WHERE run_id IN ({runs})", old)
    for table in ("events", "log_lines"):
        connection.execute(f"DELETE FROM {table} WHERE run_id IS NULL AND time < ?", old)
    connection.execute("DELETE FROM runs WHERE started_at < ?", old)
