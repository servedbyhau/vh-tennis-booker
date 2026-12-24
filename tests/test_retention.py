"""Tests for how long the data folder keeps the words and the tickets' pictures."""

from __future__ import annotations

import os
from datetime import date, datetime

import pytest

from court_booker import retention
from court_booker.history import History, connect
from court_booker.paths import DataFolder
from court_booker.tickets import Ticket


def book(data: DataFolder, store: History, code: str, taken: datetime, play_date: str) -> None:
    """Record a ticket booked at ``taken`` with its picture, dated as it was taken."""
    ticket = Ticket(code, "Sân Tennis", "S6", play_date, "18:00 - 19:00", "Đã đăng ký", None)
    store.save_tickets(0, [ticket], {code: f"{code}.png"}, taken)
    photo = data.tickets / f"{code}.png"
    photo.write_bytes(b"x")
    os.utime(photo, (taken.timestamp(), taken.timestamp()))


@pytest.fixture
def booked(tmp_path):
    """A data folder with a ticket booked at 06:02 on each day, 2026-11-20 to 23, played two
    days later, and a run with its slot, event and log line on the first of those days."""
    data = DataFolder(tmp_path).ensure()
    data.tickets.mkdir()
    store = History(connect(data.database))
    for day in range(20, 24):
        book(data, store, f"{day}", datetime(2026, 11, day, 6, 2), f"2026-11-{day + 2}")
    with store.connection as db:
        run = db.execute(
            "INSERT INTO runs (trigger, dry_run, version, started_at, status)"
            " VALUES ('scheduled', 0, '1', '2026-11-20T05:45:00.000', 'ok')"
        ).lastrowid
        db.execute(
            "INSERT INTO run_slots (run_id, slot, ok, finished_at, seconds, commands)"
            " VALUES (?, '18:00 - 19:00', 1, '2026-11-20T06:00:05.000', 5, 16)",
            (run,),
        )
        for run_id in (run, None):
            db.execute(
                "INSERT INTO events (run_id, time, category, kind, data)"
                " VALUES (?, '2026-11-20T06:00:00.000', 'run', 'run_started', '{}')",
                (run_id,),
            )
            db.execute(
                "INSERT INTO log_lines (run_id, time, level, message)"
                " VALUES (?, '2026-11-20T06:00:00.000', 'INFO', 'started')",
                (run_id,),
            )
    store.connection.close()
    return data


def kept(data: DataFolder) -> tuple[list[str], list[str]]:
    """Return the codes still in the database and the pictures still in the folder."""
    connection = connect(data.database)
    codes = [row[0] for row in connection.execute("SELECT code FROM tickets ORDER BY code")]
    connection.close()
    return codes, sorted(path.stem for path in data.tickets.iterdir())


def counts(data: DataFolder) -> dict[str, int]:
    """Return how many rows each table of the runs and the tickets' statuses holds."""
    connection = connect(data.database)
    tables = ("runs", "run_slots", "events", "log_lines", "ticket_changes")
    found = {
        table: connection.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] for table in tables
    }
    connection.close()
    return found


ALL = ["20", "21", "22", "23"]


@pytest.mark.parametrize(
    ("today", "codes", "pictures"),
    [
        (date(2026, 11, 22), ALL, ALL),
        (date(2026, 11, 30), ALL, ALL),  # the month's pictures stay to its last day
        (date(2026, 12, 1), ALL, []),
        (date(2027, 11, 30), ALL, []),  # the words stay the 12 whole months before
        (date(2027, 12, 1), [], []),
    ],
)
def test_a_ticket_stays_a_year_and_its_picture_its_month(booked, today, codes, pictures):
    retention.forget_expired(booked, today)
    assert kept(booked) == (codes, pictures)


def test_a_ticket_of_another_month_names_no_picture(booked):
    retention.forget_expired(booked, date(2026, 12, 1))
    connection = connect(booked.database)
    photos = connection.execute("SELECT DISTINCT photo FROM tickets").fetchall()
    connection.close()
    assert photos == [(None,)]


def test_a_picture_of_the_month_booked_the_month_before_stays(tmp_path):
    data = DataFolder(tmp_path).ensure()
    data.tickets.mkdir()
    store = History(connect(data.database))
    book(data, store, "30", datetime(2026, 11, 29, 6, 2), "2026-12-01")
    store.connection.close()
    retention.forget_expired(data, date(2026, 12, 1))
    assert kept(data) == (["30"], ["30"])


def test_the_runs_and_statuses_go_with_the_year(booked):
    whole = {"runs": 1, "run_slots": 1, "events": 2, "log_lines": 2, "ticket_changes": 4}
    retention.forget_expired(booked, date(2027, 11, 30))
    assert counts(booked) == whole

    retention.forget_expired(booked, date(2027, 12, 1))
    assert counts(booked) == dict.fromkeys(whole, 0)


@pytest.mark.parametrize(
    ("today", "since"),
    [
        (date(2026, 12, 14), date(2025, 12, 1)),
        (date(2026, 1, 1), date(2025, 1, 1)),
        (date(2027, 2, 28), date(2026, 2, 1)),
    ],
)
def test_the_twelve_months_before_are_kept(today, since):
    assert retention.kept_since(today) == since
    assert retention.pictures_since(today) == today.replace(day=1)


def test_a_picture_no_ticket_names_goes_by_its_own_date(booked):
    connection = connect(booked.database)
    with connection:
        connection.execute("DELETE FROM tickets")
    connection.close()
    retention.forget_expired(booked, date(2026, 12, 1))
    assert kept(booked) == ([], [])


def test_nothing_is_made_where_nothing_was_kept(tmp_path):
    retention.forget_expired(DataFolder(tmp_path), date(2026, 11, 22))
    assert list(tmp_path.iterdir()) == []


def test_data_that_cannot_be_deleted_only_warns(tmp_path, caplog):
    (tmp_path / "booker.db").write_bytes(b"no database at all" * 100)
    retention.forget_expired(DataFolder(tmp_path), date(2026, 11, 22))
    assert "Could not delete the expired data" in caplog.text
