"""``court-booker quota`` with a fake device: what it reads and reports."""

import json
import sqlite3
import subprocess
from datetime import date, datetime

import pytest

from court_booker import cli, machine_task, quota_command
from court_booker.errors import LockHeldError
from court_booker.quota import Quota


class At(datetime):
    """The time of day the command runs at, 10:00 unless set."""

    moment = datetime(2026, 11, 24, 10, 0)

    @classmethod
    def now(cls, tz=None):
        return cls.moment


class FakeDevice:
    connected = True
    hung = False

    def close(self):
        pass


class FakeSupervisor:
    def __init__(self, config, driver, report):
        self.config = config
        self.device = FakeDevice()
        made.append(self)

    def prepare(self, booker, deadline):
        pass


made = []


@pytest.fixture
def command(monkeypatch, tmp_path):
    """Run ``court-booker quota`` with a fake device; return its exit code."""
    made.clear()
    monkeypatch.setattr(machine_task, "datetime", At)
    monkeypatch.setattr(quota_command, "datetime", At)
    monkeypatch.setattr(machine_task, "Supervisor", FakeSupervisor)
    monkeypatch.setattr(machine_task, "_mumu_off", lambda config: False)
    reads = []

    def read_quotas(booker, play_date, moment, report, account_id=None, seen=None):
        reads.append((play_date, moment, account_id))
        return run.found

    monkeypatch.setattr(quota_command, "read_quotas", read_quotas)

    def run(*argv):
        return cli.main(["quota", "--config", str(tmp_path / "missing.toml"), *argv])

    run.reads = reads
    run.found = [Quota("Sân Tennis", "2026-11", 3, "2026-11-27", 0)]
    return run


def events(data_home):
    with sqlite3.connect(data_home / "booker.db") as db:
        rows = db.execute("SELECT kind, data FROM events").fetchall()
    return [(kind, json.loads(data)) for kind, data in rows]


def test_the_quota_is_read_for_the_day_the_next_run_books(command, data_home, monkeypatch):
    assert command("--instance", "0") == cli.EXIT_OK

    ((day, moment, account),) = command.reads
    # At 10:00 the next run is tomorrow's, for the day after it.
    assert (day, moment, account) == (date(2026, 11, 27), "asked", None)
    assert made[0].config.mumu_index == 0

    monkeypatch.setattr(At, "moment", datetime(2026, 11, 24, 5, 30))
    command()
    assert command.reads[-1][0] == date(2026, 11, 26)  # before the opening: today's


@pytest.fixture
def told(monkeypatch):
    """The warnings that the next run has too few left: (left, MuMu instance)."""
    found = []
    monkeypatch.setattr(
        cli,
        "tell_short_quota",
        lambda config, quota, left, holder, instance: found.append((left, instance)),
    )
    return found


def test_the_evening_warns_when_the_next_run_has_too_few_left(command, told, monkeypatch):
    monkeypatch.setattr(At, "moment", datetime(2026, 11, 24, 21, 5))
    command.found = [Quota("Sân Tennis", "2026-11", 7, "2026-11-27", 0)]

    assert command("--evening") == cli.EXIT_OK

    assert command.reads == [(date(2026, 11, 27), "evening", None)]
    assert told == [(1, 0)]  # one left for the two slots of the default config


@pytest.mark.parametrize(
    ("used", "days", "warned"),
    [
        (6, "", False),  # two left for two slots
        (7, "days = [0]\n", False),  # the next run (a Friday) books nothing
    ],
)
def test_the_evening_warns_of_nothing_else(
    command, told, monkeypatch, tmp_path, used, days, warned
):
    monkeypatch.setattr(At, "moment", datetime(2026, 11, 24, 21, 5))
    (tmp_path / "missing.toml").write_text(days, encoding="utf-8")
    command.found = [Quota("Sân Tennis", "2026-11", used, "2026-11-27", 0)]

    assert command("--evening") == cli.EXIT_OK

    assert told == []


def test_a_read_when_asked_warns_of_nothing(command, told, monkeypatch):
    command.found = [Quota("Sân Tennis", "2026-11", 8, "2026-11-27", 0)]

    assert command() == cli.EXIT_OK

    assert told == []


class Finished:
    def __init__(self, returncode):
        self.returncode = returncode


def test_the_evening_reads_each_machine_in_turn(tmp_path, monkeypatch):
    config = tmp_path / "config.toml"
    config.write_text(
        "mumu_index = 0\n[[instances]]\nmumu_index = 1\n[[instances]]\nmumu_index = 2\n",
        encoding="utf-8",
    )
    calls = []

    def run(command, **kwargs):
        calls.append((command, kwargs["timeout"]))
        if "2" in command:
            raise subprocess.TimeoutExpired(command, kwargs["timeout"])
        return Finished(5 if "1" in command else 0)

    code = quota_command.evening(["--config", str(config)], run=run, engine=["engine"])

    assert code == 1  # MuMu 1 was busy and MuMu 2 never ended
    expected = ["engine", "quota", "--config", str(config.resolve()), "--evening"]
    assert calls == [
        (expected, quota_command.MACHINE_SECONDS),
        ([*expected, "--instance", "1"], quota_command.MACHINE_SECONDS),
        ([*expected, "--instance", "2"], quota_command.MACHINE_SECONDS),
    ]


def test_the_evening_is_done_once_every_machine_is_read(tmp_path):
    config = tmp_path / "config.toml"
    config.write_text("mumu_index = 1\n", encoding="utf-8")
    calls = []

    def run(command, **kwargs):
        calls.append(command)
        return Finished(0)

    assert quota_command.evening(["--config", str(config)], run=run, engine=["e"]) == 0
    assert calls == [["e", "quota", "--config", str(config.resolve()), "--evening"]]


def test_cli_dispatches_the_evening(monkeypatch):
    seen = []
    monkeypatch.setattr(quota_command, "evening", lambda argv: seen.append(argv) or 0)

    assert cli.main(["evening", "--config", "x.toml"]) == 0
    assert seen == [["--config", "x.toml"]]


def test_a_page_not_read_far_enough_fails_the_command(command, data_home):
    command.found = None

    assert command() == cli.EXIT_ROUND_FAILED

    (failed,) = [data for kind, data in events(data_home) if kind == "quota_not_read"]
    assert "not read back far enough" in failed["reason"]


def test_no_quota_read_in_the_quiet_time(command, data_home, monkeypatch):
    monkeypatch.setattr(At, "moment", datetime(2026, 11, 24, 5, 50))

    assert command() == cli.EXIT_BAD_REQUEST
    assert made == []
    ((kind, data),) = events(data_home)
    assert kind == "quota_not_read"
    assert "No quota from 05:45" in data["reason"]


def test_a_machine_busy_with_a_run_reads_nothing(command, monkeypatch):
    def busy(self, trigger):
        raise LockHeldError("Another run is in progress")

    monkeypatch.setattr(machine_task.RunLock, "acquire", busy)

    assert command() == cli.EXIT_BUSY
    assert command.reads == []
