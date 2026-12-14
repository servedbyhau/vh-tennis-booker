"""Scheduled-task tests with a fake schtasks; Task Scheduler is never touched."""

import subprocess
import xml.etree.ElementTree as ET
from datetime import date, datetime
from pathlib import Path

import pytest

from court_booker import schedule
from court_booker.errors import ScheduleError

NS = {"t": "http://schemas.microsoft.com/windows/2004/02/mit/task"}
PYTHON = Path("C:/Python/pythonw.exe")
APP = Path("C:/Users/Hau/AppData/Local/Court Booker/court-booker.exe")
CONFIG = Path("D:/VH-Booker/vh-tennis-booker/config.toml")


def build(**overrides):
    kwargs = {
        "wake_at": "05:45",
        "engine": [str(PYTHON), "-m", "court_booker"],
        "config_path": CONFIG,
        "user": r"PC\Hau",
        "today": date(2026, 10, 8),
    }
    kwargs.update(overrides)
    xml = schedule.build_task_xml(**kwargs)
    # ElementTree rejects an encoding declaration on a str; drop the first line.
    return ET.fromstring(xml.split("\n", 1)[1])


def text(root, path):
    return root.find(path, NS).text


def test_task_runs_daily_at_wake_time_and_wakes_the_pc():
    root = build()
    assert text(root, "t:Triggers/t:CalendarTrigger/t:StartBoundary") == "2026-10-08T05:45:00"
    assert text(root, ".//t:DaysInterval") == "1"
    assert text(root, "t:Settings/t:WakeToRun") == "true"
    assert text(root, "t:Settings/t:StartWhenAvailable") == "true"  # a missed start runs late
    assert text(root, "t:Settings/t:DisallowStartIfOnBatteries") == "false"
    assert text(root, ".//t:LogonType") == "InteractiveToken"
    assert text(root, ".//t:UserId") == r"PC\Hau"


def test_task_runs_scheduled_booking_with_absolute_config():
    root = build()
    assert Path(text(root, ".//t:Exec/t:Command")) == PYTHON
    arguments = text(root, ".//t:Exec/t:Arguments")
    assert arguments == f'-m court_booker --config "{CONFIG}" --scheduled'
    assert Path(text(root, ".//t:Exec/t:WorkingDirectory")) == CONFIG.parent


def test_the_packaged_app_runs_itself_without_python_arguments():
    root = build(engine=[str(APP)])
    assert Path(text(root, ".//t:Exec/t:Command")) == APP
    assert text(root, ".//t:Exec/t:Arguments") == f'--config "{CONFIG}" --scheduled'


def test_install_uses_the_windowless_engine_by_default(monkeypatch):
    monkeypatch.setattr(schedule, "engine_command", lambda *, windowless: [f"w={windowless}"])
    calls = []

    def run(argv):
        calls.append(Path(argv[argv.index("/XML") + 1]).read_text(encoding="utf-16"))
        return subprocess.CompletedProcess(argv, 0, stdout="SUCCESS", stderr="")

    schedule.install(CONFIG, "05:45", run=run, user=r"PC\Hau")

    assert "<Command>w=True</Command>" in calls[0]


def test_special_characters_are_escaped():
    root = build(user=r"R&D\Hau")
    assert text(root, ".//t:UserId") == r"R&D\Hau"


def test_install_passes_utf16_xml_to_schtasks():
    calls = []

    def run(argv):
        xml_path = Path(argv[argv.index("/XML") + 1])
        calls.append((argv, xml_path.read_text(encoding="utf-16")))
        return subprocess.CompletedProcess(argv, 0, stdout="SUCCESS", stderr="")

    schedule.install(CONFIG, "05:45", run=run, engine=[str(PYTHON)], user=r"PC\Hau")

    argv, xml = calls[0]
    assert argv[:4] == ["schtasks", "/Create", "/TN", "court-booker"]
    assert argv[-1] == "/F"
    assert "<WakeToRun>true</WakeToRun>" in xml
    argv, xml = calls[1]
    assert argv[:4] == ["schtasks", "/Create", "/TN", "court-booker-evening"]
    assert "evening --config" in xml


def test_the_evening_task_reads_the_quota_at_2105_and_catches_up_a_missed_start():
    xml = schedule.build_evening_xml(
        engine=[str(PYTHON), "-m", "court_booker"],
        config_path=CONFIG,
        user=r"PC\Hau",
        today=date(2026, 12, 1),
    )
    root = ET.fromstring(xml.split("\n", 1)[1])

    assert text(root, "t:Triggers/t:CalendarTrigger/t:StartBoundary") == "2026-12-01T21:05:00"
    assert text(root, "t:Settings/t:WakeToRun") == "true"
    assert text(root, "t:Settings/t:StartWhenAvailable") == "true"  # its hours tell (quota_command)
    assert text(root, "t:Settings/t:ExecutionTimeLimit") == "PT9H"  # reads again till 05:15
    assert text(root, ".//t:Exec/t:Arguments") == f'-m court_booker evening --config "{CONFIG}"'
    assert "left" in text(root, "t:RegistrationInfo/t:Description")


@pytest.mark.parametrize(("evening", "deleted"), [(0, 2), (1, 1)])
def test_remove_deletes_the_evening_task_too_when_there(evening, deleted):
    calls = []

    def run(argv):
        calls.append(argv)
        code = evening if argv[1] == "/Query" else 0
        return subprocess.CompletedProcess(argv, code, stdout="", stderr="")

    schedule.remove(run=run)

    assert [argv[3] for argv in calls if argv[1] == "/Delete"] == [
        "court-booker",
        "court-booker-evening",
    ][:deleted]


def test_schtasks_failure_raises():
    def run(argv):
        return subprocess.CompletedProcess(argv, 1, stdout="", stderr="ERROR: Access is denied.")

    with pytest.raises(ScheduleError, match="Access is denied"):
        schedule.remove(run=run)


def test_install_rejects_wake_after_start(tmp_path, monkeypatch):
    config = tmp_path / "config.toml"
    config.write_text('start_at = "06:00"\n', encoding="utf-8")
    monkeypatch.setattr(schedule, "install", lambda *a, **k: pytest.fail("must not install"))
    assert schedule.main(["install", "--config", str(config), "--wake", "06:30"]) == 1


def test_install_allows_wake_timers(tmp_path, monkeypatch):
    config = tmp_path / "config.toml"
    config.write_text('wake_at = "05:50"\nstart_at = "06:00"\n', encoding="utf-8")
    calls = []
    monkeypatch.setattr(schedule, "install", lambda *a, **k: calls.append("install"))
    monkeypatch.setattr(schedule, "ensure_wake_timers", lambda: calls.append("wake"))

    assert schedule.main(["install", "--config", str(config)]) == 0
    assert calls == ["install", "wake"]


def test_cli_dispatches_schedule(monkeypatch):
    import court_booker.cli as cli

    seen = []
    monkeypatch.setattr(cli.schedule, "main", lambda argv: seen.append(argv) or 0)
    assert cli.main(["schedule", "status"]) == 0
    assert seen == [["status"]]


@pytest.mark.parametrize(("returncode", "expected"), [(0, True), (1, False)])
def test_installed_asks_schtasks(returncode, expected):
    calls = []

    def run(argv):
        calls.append(argv)
        return subprocess.CompletedProcess(argv, returncode, stdout="", stderr="")

    assert schedule.installed(run) is expected
    assert calls == [["schtasks", "/Query", "/TN", "court-booker"]]


def test_installed_without_schtasks_raises():
    def run(argv):
        raise FileNotFoundError("schtasks")

    with pytest.raises(ScheduleError, match="could not run"):
        schedule.installed(run)


def test_the_next_start_is_today_until_it_passes():
    assert schedule.next_start(datetime(2026, 10, 13, 5, 59), "06:00") == datetime(
        2026, 10, 13, 6, 0
    )
    assert schedule.next_start(datetime(2026, 10, 13, 6, 0), "06:00") == datetime(
        2026, 10, 14, 6, 0
    )
    assert schedule.next_start(datetime(2026, 10, 31, 18, 0), "06:00") == datetime(
        2026, 11, 1, 6, 0
    )
