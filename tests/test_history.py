"""Tests for the history database."""

import json
import logging
import sqlite3
import threading
from datetime import date, datetime, timedelta

import pytest

from court_booker import history, history_read
from court_booker.events import EventKind, Reporter
from court_booker.tickets import Ticket

START = datetime(2026, 10, 13, 5, 50, 3, 257000)


@pytest.fixture
def connection(tmp_path):
    connection = history.connect(tmp_path / "booker.db")
    yield connection
    connection.close()


def ticking_clock():
    """Return a clock that moves one second per call."""
    moments = (START + timedelta(seconds=step) for step in range(1000))
    return lambda: next(moments)


def play_run(report):
    """Report a two-slot scheduled run where the second slot is fully booked."""
    report(
        EventKind.RUN_STARTED,
        trigger="scheduled",
        dry_run=False,
        slots=["18:00 - 19:00", "19:00 - 20:00"],
        start="2026-10-13T06:00:00",
        version="0.5.0",
        device=1,
    )
    report(EventKind.DEVICE_READY)
    report(EventKind.APP_READY)
    report(
        EventKind.BOOKING_STARTED,
        date="2026-10-15",
        court="S6 - Sân tennis",
        slots=["18:00 - 19:00", "19:00 - 20:00"],
        dry_run=False,
    )
    report(EventKind.SLOT_STARTED, slot="18:00 - 19:00", round=1, rounds=2)
    report(EventKind.SLOT_BOOKED, slot="18:00 - 19:00", seconds=7.8, commands=51, dry_run=False)
    report(EventKind.SLOT_STARTED, slot="19:00 - 20:00", round=2, rounds=2)
    report(
        EventKind.SLOT_FAILED,
        slot="19:00 - 20:00",
        reason="Slot 19:00 - 20:00 is fully booked",
        seconds=2.1,
        commands=12,
    )
    report(EventKind.RUN_FINISHED, status="partial", booked=1, total=2, error=None)


def rows(connection, sql):
    connection.row_factory = sqlite3.Row
    return [dict(row) for row in connection.execute(sql)]


def tables(connection):
    rows = connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
    return {name for (name,) in rows}


TABLES = {
    "runs",
    "run_slots",
    "events",
    "log_lines",
    "tickets",
    "customers",
    "accounts",
    "ticket_changes",
    "releases",
}


def test_connect_creates_the_tables(tmp_path):
    connection = history.connect(tmp_path / "data" / "booker.db")

    assert tables(connection) == TABLES
    assert connection.execute("PRAGMA user_version").fetchone()[0] == history.SCHEMA_VERSION
    assert connection.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
    connection.close()


def test_migrate_twice_changes_nothing(connection):
    assert history.migrate(connection) == history.SCHEMA_VERSION
    assert history.migrate(connection) == history.SCHEMA_VERSION


def test_newer_database_is_left_as_it_is(connection):
    connection.execute(f"PRAGMA user_version = {history.SCHEMA_VERSION + 1}")

    assert history.migrate(connection) == history.SCHEMA_VERSION + 1
    assert tables(connection) == TABLES


def test_runs_of_the_first_schema_keep_no_device(tmp_path):
    path = tmp_path / "booker.db"
    first = sqlite3.connect(path)
    first.executescript(history.MIGRATIONS[0])
    first.execute("PRAGMA user_version = 1")
    first.execute(
        "INSERT INTO runs (trigger, dry_run, version, started_at, status)"
        " VALUES ('scheduled', 0, '0.12.0', '2026-10-24T05:50:00', 'ok')"
    )
    first.commit()
    first.close()

    connection = history_read.open_read_only(path)  # migrates it before reading
    (run,) = history_read.list_runs(connection)
    connection.close()

    assert run["device"] is None


def test_slots_need_an_existing_run(connection):
    with pytest.raises(sqlite3.IntegrityError):
        connection.execute(
            "INSERT INTO run_slots (run_id, slot, ok, finished_at, seconds, commands)"
            " VALUES (99, '18:00 - 19:00', 1, '2026-10-13T06:00:07', 7.0, 16)"
        )


def test_a_run_and_its_slots_are_recorded(connection):
    store = history.History(connection)

    play_run(Reporter(store, clock=ticking_clock()))

    assert rows(connection, "SELECT * FROM runs") == [
        {
            "id": store.run_id,
            "trigger": "scheduled",
            "dry_run": 0,
            "version": "0.5.0",
            "started_at": "2026-10-13T05:50:03.257",
            "finished_at": "2026-10-13T05:50:11.257",
            "play_date": "2026-10-15",
            "court": "S6 - Sân tennis",
            "status": "partial",
            "error": None,
            "device": 1,
            "account_id": None,
            "customer": None,
            "account": None,
        }
    ]
    assert rows(connection, "SELECT * FROM run_slots") == [
        {
            "id": 1,
            "run_id": store.run_id,
            "slot": "18:00 - 19:00",
            "ok": 1,
            "reason": None,
            "finished_at": "2026-10-13T05:50:08.257",
            "seconds": 7.8,
            "commands": 51,
        },
        {
            "id": 2,
            "run_id": store.run_id,
            "slot": "19:00 - 20:00",
            "ok": 0,
            "reason": "Slot 19:00 - 20:00 is fully booked",
            "finished_at": "2026-10-13T05:50:10.257",
            "seconds": 2.1,
            "commands": 12,
        },
    ]


def test_a_booked_slot_records_the_court_the_app_booked(connection):
    store = history.History(connection)
    report = Reporter(store, clock=ticking_clock())
    report(EventKind.RUN_STARTED, trigger="manual", dry_run=False, version="0.13.1")
    report(EventKind.BOOKING_STARTED, date="2026-11-01", court="S6 - Sân tennis", slots=[])
    report(EventKind.SLOT_FAILED, slot="18:00 - 19:00", reason="full", seconds=2, commands=9)
    assert rows(connection, "SELECT court FROM runs") == [{"court": "S6 - Sân tennis"}]

    report(
        EventKind.SLOT_BOOKED,
        slot="19:00 - 20:00",
        seconds=4,
        commands=16,
        shown_court="S8 - Sân tennis",
    )

    assert rows(connection, "SELECT court FROM runs") == [{"court": "S8 - Sân tennis"}]


def test_a_run_stays_running_until_it_finishes(connection):
    report = Reporter(history.History(connection), clock=ticking_clock())

    report(EventKind.RUN_STARTED, trigger="dry_run", dry_run=True, version="0.5.0")

    assert rows(connection, "SELECT status, finished_at FROM runs") == [
        {"status": "running", "finished_at": None}
    ]


def test_every_event_becomes_an_activity_step(connection):
    store = history.History(connection)

    play_run(Reporter(store, clock=ticking_clock()))

    steps = rows(connection, "SELECT run_id, category, kind FROM events ORDER BY id")
    assert {step["run_id"] for step in steps} == {store.run_id}
    assert [(step["category"], step["kind"]) for step in steps] == [
        ("step", "run_started"),
        ("step", "device_ready"),
        ("step", "app_ready"),
        ("step", "booking_started"),
        ("slot", "slot_started"),
        ("slot", "slot_booked"),
        ("slot", "slot_started"),
        ("error", "slot_failed"),
        ("step", "run_finished"),
    ]


def test_step_data_is_kept_as_json(connection):
    play_run(Reporter(history.History(connection), clock=ticking_clock()))

    query = "SELECT data FROM events WHERE kind = 'booking_started'"
    (data,) = connection.execute(query).fetchone()
    assert '"court": "S6 - Sân tennis"' in data
    assert json.loads(data)["slots"] == ["18:00 - 19:00", "19:00 - 20:00"]


def test_app_events_have_their_own_categories(connection):
    report = Reporter(history.History(connection), clock=ticking_clock())

    report(EventKind.SETUP_ITEM, item="wake_timers", status="fixed", detail="enabled")
    report(EventKind.SETTINGS_SAVED, changed=["slots"])
    report(EventKind.SCHEDULE_ENABLED, wake_at="05:50", start_at="06:00")

    assert rows(connection, "SELECT run_id, category FROM events ORDER BY id") == [
        {"run_id": None, "category": "setup"},
        {"run_id": None, "category": "settings"},
        {"run_id": None, "category": "schedule"},
    ]


def test_a_run_that_ends_with_an_error_is_an_error_step(connection):
    report = Reporter(history.History(connection), clock=ticking_clock())

    report(EventKind.RUN_STARTED, trigger="scheduled", dry_run=False, version="0.5.0")
    report(EventKind.RUN_FINISHED, status="failed", booked=0, total=0, error="adb lost")

    assert rows(connection, "SELECT category FROM events WHERE kind = 'run_finished'") == [
        {"category": "error"}
    ]


@pytest.fixture
def capture(connection):
    """Return a history whose handler listens to a test logger, and that logger."""
    store = history.History(connection)
    log = logging.getLogger("court_booker.tests.history")
    log.setLevel(logging.DEBUG)
    log.addHandler(store.handler)
    yield store, log
    log.removeHandler(store.handler)


def log_lines(connection):
    return rows(connection, "SELECT run_id, level, message FROM log_lines ORDER BY id")


def test_lines_before_the_run_are_stored_with_it(connection, capture):
    store, log = capture
    report = Reporter(store, clock=ticking_clock())

    log.info("court-booker 0.5.0")
    assert log_lines(connection) == []
    report(EventKind.RUN_STARTED, trigger="manual", dry_run=False, version="0.5.0")
    log.debug("Connected to 127.0.0.1:16384")

    assert log_lines(connection) == [
        {"run_id": store.run_id, "level": "INFO", "message": "court-booker 0.5.0"},
        {"run_id": store.run_id, "level": "DEBUG", "message": "Connected to 127.0.0.1:16384"},
    ]


def test_lines_logged_on_the_device_thread_are_stored(connection, capture):
    # The driver logs inside device calls, which the watchdog runs on its own thread.
    store, log = capture
    Reporter(store, clock=ticking_clock())(
        EventKind.RUN_STARTED, trigger="manual", dry_run=False, version="0.8.0"
    )

    worker = threading.Thread(target=lambda: log.info("Starting the driver"))
    worker.start()
    worker.join()

    assert not store.failed
    assert log_lines(connection)[-1]["message"] == "Starting the driver"


def test_lines_without_a_run_are_stored_on_close(connection, capture):
    store, log = capture

    log.error("Unknown config key: 'unknown'")
    log.removeHandler(store.handler)
    store.handler.close()

    assert log_lines(connection) == [
        {"run_id": None, "level": "ERROR", "message": "Unknown config key: 'unknown'"}
    ]


def test_a_line_keeps_its_traceback_and_time(connection, capture):
    store, log = capture
    Reporter(store, clock=ticking_clock())(
        EventKind.RUN_STARTED, trigger="manual", dry_run=False, version="0.5.0"
    )

    try:
        raise OSError("adb lost")
    except OSError:
        log.exception("Unexpected error")

    ((time, message),) = connection.execute("SELECT time, message FROM log_lines").fetchall()
    assert message.startswith("Unexpected error\nTraceback")
    assert message.endswith("OSError: adb lost")
    assert datetime.fromisoformat(time) <= datetime.now()


def test_logging_goes_on_when_the_database_fails(connection, capture):
    store, log = capture
    Reporter(store, clock=ticking_clock())(
        EventKind.RUN_STARTED, trigger="manual", dry_run=False, version="0.5.0"
    )
    connection.close()

    log.info("Tapped 'Sân Tennis'")
    log.info("Selected date 2026-10-15")

    assert store.failed


def test_runs_left_running_are_marked_interrupted(connection, caplog):
    caplog.set_level(logging.INFO, logger="court_booker")
    started = {"trigger": "dry_run", "dry_run": True, "version": "0.5.0"}
    Reporter(history.History(connection), clock=ticking_clock())(EventKind.RUN_STARTED, **started)
    store = history.History(connection)
    Reporter(store, clock=ticking_clock())(EventKind.RUN_STARTED, **started)

    store.interrupt_stale_runs()

    assert rows(connection, "SELECT id, status FROM runs ORDER BY id") == [
        {"id": 1, "status": "interrupted"},
        {"id": 2, "status": "running"},
    ]
    assert "Marked 1 run(s) left running as interrupted" in caplog.text


def test_a_database_error_turns_history_off_once(connection, caplog):
    caplog.set_level(logging.WARNING, logger="court_booker")
    store = history.History(connection)
    report = Reporter(store, clock=ticking_clock())
    connection.close()

    play_run(report)

    assert store.failed
    assert caplog.text.count("History database failed") == 1
    assert "Event sink failed" not in caplog.text


def test_held_writes_wait_in_memory_until_released(connection, capture):
    store, log = capture
    report = Reporter(store, clock=ticking_clock())
    report(EventKind.RUN_STARTED, trigger="scheduled", dry_run=False, version="0.5.0")

    store.hold()
    store.hold()  # the second changes nothing
    log.info("Tapped 'Sân Tennis'")
    report(EventKind.SLOT_BOOKED, slot="18:00 - 19:00", seconds=5.4, commands=75, dry_run=False)
    held = [line["message"] for line in log_lines(connection)]
    slots_held = rows(connection, "SELECT slot FROM run_slots")
    store.release()
    log.info("Reading the tickets")

    assert "Tapped 'Sân Tennis'" not in held
    assert slots_held == []
    messages = [line["message"] for line in log_lines(connection)]
    assert messages.index("Tapped 'Sân Tennis'") < messages.index("Reading the tickets")
    booked = rows(connection, "SELECT slot, ok FROM run_slots")
    assert booked == [{"slot": "18:00 - 19:00", "ok": 1}]
    assert not store.failed


def test_closing_writes_what_is_held(tmp_path, connection, capture):
    store, log = capture
    Reporter(store, clock=ticking_clock())(
        EventKind.RUN_STARTED, trigger="scheduled", dry_run=False, version="0.5.0"
    )
    store.hold()
    log.info("Booked 18:00 - 19:00")

    log.removeHandler(store.handler)
    store.close()

    reader = sqlite3.connect(tmp_path / "booker.db")
    messages = [message for (message,) in reader.execute("SELECT message FROM log_lines")]
    reader.close()
    assert "Booked 18:00 - 19:00" in messages


def test_a_held_write_that_fails_turns_history_off_once(connection, caplog):
    caplog.set_level(logging.WARNING, logger="court_booker")
    store = history.History(connection)
    report = Reporter(store, clock=ticking_clock())
    report(EventKind.RUN_STARTED, trigger="scheduled", dry_run=False, version="0.5.0")
    store.hold()
    report(EventKind.SLOT_STARTED, slot="18:00 - 19:00", round=1, rounds=1)
    connection.close()

    store.release()
    report(EventKind.RUN_FINISHED, status="ok", booked=1, total=1)

    assert store.failed
    assert caplog.text.count("History database failed") == 1


def ticket(code="1234567", status_text="Đã đăng ký", **fields):
    values = {
        "code": code,
        "utility": "Sân Tennis",
        "court": "S6 - Sân tennis",
        "play_date": "2026-10-03",
        "slot": "19:00 - 20:00",
        "status_text": status_text,
        "created_at": "2026-10-01T06:00",
    }
    return Ticket(**{**values, **fields})


SEEN = datetime(2026, 11, 22, 6, 1, 12)


def test_a_ticket_keeps_its_picture_and_takes_its_new_status(connection):
    store = history.History(connection)
    store.save_tickets(1, [ticket()], {"1234567": "1234567.png"}, SEEN)
    store.save_tickets(2, [ticket(status_text="Đã huỷ")], {}, SEEN + timedelta(days=1))
    rows = connection.execute("SELECT code, device, status, seen_at, photo FROM tickets").fetchall()
    assert rows == [("1234567", 2, "cancelled", "2026-11-23T06:01:12.000", "1234567.png")]


def test_each_status_a_ticket_takes_is_in_its_ledger(connection):
    store = history.History(connection)
    store.save_tickets(1, [ticket()], {}, SEEN)
    store.seen_on(1)([ticket()])  # the same status: no line
    store.save_tickets(1, [ticket(status_text="Đã sử dụng")], {}, SEEN + timedelta(hours=14))
    store.save_tickets(1, [ticket(status_text="Đã huỷ")], {}, SEEN + timedelta(days=1))

    rows = connection.execute(
        "SELECT code, status_from, status_to, status_text, seen_at FROM ticket_changes ORDER BY id"
    ).fetchall()
    assert rows == [
        ("1234567", None, "registered", "Đã đăng ký", "2026-11-22T06:01:12.000"),
        ("1234567", "registered", "used", "Đã sử dụng", "2026-11-22T20:01:12.000"),
        ("1234567", "used", "cancelled", "Đã huỷ", "2026-11-23T06:01:12.000"),
    ]


def test_a_quota_read_records_the_cards_it_saw(connection):
    store = history.History(connection)
    store.save_tickets(1, [ticket()], {"1234567": "1234567.png"}, SEEN)
    store.seen_on(1)([ticket(status_text="Đã huỷ")])
    rows = connection.execute("SELECT status, photo FROM tickets").fetchall()
    assert rows == [("cancelled", "1234567.png")]


def test_a_ticket_taken_off_the_list_stays_off(connection):
    store = history.History(connection)
    store.save_tickets(1, [ticket(status_text="Đã huỷ")], {}, SEEN)
    connection.execute("UPDATE tickets SET hidden_at = '2026-11-23T10:00:00'")
    store.seen_on(1)([ticket(status_text="Đã huỷ")])
    assert connection.execute("SELECT hidden_at FROM tickets").fetchall() == [
        ("2026-11-23T10:00:00",)
    ]


def test_a_run_and_its_tickets_are_of_their_accounts_holder(connection):
    names = "account_id, customer, account"
    run = history.History(connection)
    Reporter(run)(EventKind.RUN_STARTED, trigger="scheduled", dry_run=False, version="1")
    run.set_holder(history.Holder("a1", "An", "Căn A"))
    run.save_tickets(1, [ticket()], {}, SEEN)

    assert connection.execute(f"SELECT {names} FROM runs").fetchall() == [("a1", "An", "Căn A")]
    assert connection.execute(f"SELECT {names} FROM tickets").fetchall() == [("a1", "An", "Căn A")]

    # Read again on a machine without a chosen account: it stays theirs.
    history.History(connection).save_tickets(1, [ticket()], {}, SEEN)
    assert connection.execute(f"SELECT {names} FROM tickets").fetchall() == [("a1", "An", "Căn A")]


def test_tickets_that_cannot_be_saved_only_warn(connection, caplog):
    store = history.History(connection)
    connection.execute("DROP TABLE tickets")
    with caplog.at_level(logging.WARNING):
        store.save_tickets(1, [ticket()], {}, SEEN)
    assert "History database failed" in caplog.text


def test_the_account_last_seen_on_a_machine_is_told(connection):
    store = history.History(connection)
    assert store.last_account(1) is None
    for device, phone in ((1, "09••••••11"), (1, "09••••••22"), (2, "09••••••33")):
        run = history.History(connection)
        report = Reporter(run)
        report(
            EventKind.RUN_STARTED, trigger="scheduled", dry_run=False, version="1", device=device
        )
        report(EventKind.ACCOUNT_CHECKED, phone=phone, switched=False)
    assert store.last_account(1) == "09••••••22"
    assert store.last_account(2) == "09••••••33"
    connection.close()
    assert store.last_account(1) is None  # a database that cannot be read


def test_an_account_a_task_logged_in_is_the_one_last_seen(connection):
    """A quota read on the check machine logs a customer in: no run then takes it for its own."""
    run = history.History(connection)
    report = Reporter(run)
    report(EventKind.RUN_STARTED, trigger="scheduled", dry_run=False, version="1", device=0)
    report(EventKind.ACCOUNT_CHECKED, phone="09••••••11", switched=False, device=0)
    task = Reporter(history.History(connection))  # no run: the event names the machine
    task(EventKind.ACCOUNT_CHECKED, phone="09••••••22", switched=True, device=0)
    task(EventKind.ACCOUNT_CHECKED, phone="09••••••33", switched=True, device=2)

    assert run.last_account(0) == "09••••••22"


def test_another_run_going_on_is_told(connection):
    first, second = history.History(connection), history.History(connection)
    Reporter(first)(EventKind.RUN_STARTED, trigger="scheduled", dry_run=False, version="1")
    assert not first.other_runs_going()
    Reporter(second)(EventKind.RUN_STARTED, trigger="scheduled", dry_run=False, version="1")
    assert first.other_runs_going()
    Reporter(second)(EventKind.RUN_FINISHED, status="ok", error=None)
    assert not first.other_runs_going()


def test_a_database_that_cannot_be_read_tells_of_no_other_run(connection):
    store = history.History(connection)
    connection.close()
    assert not store.other_runs_going()


def test_the_tickets_known_of_an_account_booked_from_a_day_on_are_told(connection):
    store = history.History(connection)
    store.set_holder(history.Holder("a1", "An", "Căn A"))
    store.save_tickets(
        1,
        [
            ticket("1", play_date="2026-11-26", created_at="2026-11-24T06:00"),
            ticket("2", play_date="2026-11-03", created_at="2026-11-01T06:00"),  # before
            ticket("3", play_date="2026-11-26", created_at=None),  # booked on or after the 23rd
            ticket("4", play_date="2026-11-25", created_at=None),  # may be of the 23rd: left
        ],
        {},
        SEEN,
    )
    other = history.History(connection)
    other.set_holder(history.Holder("a2", "Bình", "Căn B"))
    other.save_tickets(
        1, [ticket("5", play_date="2026-11-26", created_at="2026-11-24T06:00")], {}, SEEN
    )

    assert sorted(store.known_codes("a1")(date(2026, 11, 23))) == ["1", "3"]


def test_a_read_whose_cards_cannot_be_recorded_raises(connection):
    store = history.History(connection)
    connection.execute("DROP TABLE tickets")

    with pytest.raises(sqlite3.Error):
        store.seen_on(1)([ticket()])
