"""Tests for the clock sync before each wake, with fake commands and no elevation."""

import subprocess
from datetime import date
from xml.etree import ElementTree

import pytest

from court_booker import time_sync
from court_booker.cli import main as cli_main

NS = {"t": "http://schemas.microsoft.com/windows/2004/02/mit/task"}


def done(argv, code=0, stdout=""):
    return subprocess.CompletedProcess(argv, code, stdout=stdout, stderr="")


@pytest.mark.parametrize(
    ("wake", "times"),
    [
        ("05:45", ("05:44:00", "05:44:30")),
        ("06:00", ("05:59:00", "05:59:30")),
        ("00:00", ("23:59:00", "23:59:30")),
    ],
)
def test_the_clock_is_set_a_minute_and_half_a_minute_before_the_wake(wake, times):
    assert time_sync.sync_times(wake) == times


def test_the_task_runs_as_system_and_wakes_the_pc():
    xml = time_sync.build_task_xml(("05:44:00", "05:44:30"), date(2026, 11, 29))
    root = ElementTree.fromstring(xml.split("\n", 1)[1])

    starts = [node.text for node in root.findall(".//t:CalendarTrigger/t:StartBoundary", NS)]
    assert starts == ["2026-11-29T05:44:00", "2026-11-29T05:44:30"]
    assert root.find(".//t:Principal/t:UserId", NS).text == "S-1-5-18"
    assert root.find(".//t:Settings/t:WakeToRun", NS).text == "true"
    action = root.find(".//t:Exec", NS)
    assert action.find("t:Command", NS).text == "cmd.exe"
    assert action.find("t:Arguments", NS).text == (
        '/c "net start w32time >nul 2>&1 & w32tm /resync /force"'
    )


def test_switching_on_runs_install_elevated_then_remembers(tmp_path):
    marker = tmp_path / "time-sync.json"
    asked = []

    def elevate(argv, timeout):
        asked.append(list(argv))
        return 0

    found = time_sync.switch(True, marker, "05:45", elevate=elevate, engine=["cb.exe"])

    assert asked == [["cb.exe", "time-sync", "install", "05:44:00", "05:44:30"]]
    assert found == time_sync.TimeSync(on=True, times=("05:44:00", "05:44:30"))
    assert time_sync.read(marker) == found


def test_switching_off_removes_it_and_forgets(tmp_path):
    marker = tmp_path / "time-sync.json"
    marker.write_text('{"times": ["05:44:00", "05:44:30"]}', encoding="utf-8")
    asked = []

    found = time_sync.switch(
        False, marker, "05:45", elevate=lambda argv, _: asked.append(argv) or 0, engine=["cb"]
    )

    assert asked == [["cb", "time-sync", "remove"]]
    assert found == time_sync.TimeSync(on=False)
    assert not marker.exists()


def test_a_declined_question_changes_nothing(tmp_path):
    marker = tmp_path / "time-sync.json"

    def declined(argv, timeout):
        raise time_sync.TimeSyncDeclinedError("no")

    with pytest.raises(time_sync.TimeSyncDeclinedError):
        time_sync.switch(True, marker, "05:45", elevate=declined, engine=["cb"])

    assert not marker.exists()


def test_a_failed_install_is_an_error_and_changes_nothing(tmp_path):
    marker = tmp_path / "time-sync.json"

    with pytest.raises(time_sync.TimeSyncError, match="exit code 1"):
        time_sync.switch(True, marker, "05:45", elevate=lambda argv, _: 1, engine=["cb"])

    assert not marker.exists()


@pytest.mark.parametrize("text", ["", "{", "[]", '{"times": "05:44"}', '{"times": [1]}'])
def test_a_marker_not_understood_reads_as_off(tmp_path, text):
    marker = tmp_path / "time-sync.json"
    marker.write_text(text, encoding="utf-8")

    assert time_sync.read(marker) == time_sync.TimeSync(on=False)


def test_no_marker_reads_as_off(tmp_path):
    assert time_sync.read(tmp_path / "missing.json") == time_sync.TimeSync(on=False)


def test_install_takes_google_time_then_adds_the_task_and_syncs():
    calls = []

    def run(argv):
        calls.append(list(argv))
        # w32time already running: net start fails, which is fine
        return done(argv, 2 if argv[:2] == ["net", "start"] else 0)

    time_sync.install(("05:44:00", "05:44:30"), run=run, today=date(2026, 11, 29))

    assert [call[:2] for call in calls] == [
        ["sc.exe", "config"],
        ["net", "start"],
        ["w32tm", "/config"],
        ["w32tm", "/config"],
        ["schtasks", "/Create"],
        ["w32tm", "/resync"],
    ]
    assert "/manualpeerlist:time.google.com,0x8" in calls[2]
    assert calls[4][:4] == ["schtasks", "/Create", "/TN", "court-booker-timesync"]


def test_install_stops_when_the_task_is_refused():
    def run(argv):
        return done(argv, 1 if argv[0] == "schtasks" else 0, stdout="Access is denied.")

    with pytest.raises(time_sync.TimeSyncError, match="schtasks /Create failed"):
        time_sync.install(("05:44:00",), run=run, today=date(2026, 11, 29))


def test_remove_deletes_the_task_only_when_there_is_one():
    calls = []

    def run(argv):
        calls.append(list(argv))
        return done(argv, 1 if argv[1] == "/Query" else 0)

    time_sync.remove(run=run)

    assert [call[1] for call in calls] == ["/Query"]


def test_the_command_line_installs_and_removes(monkeypatch):
    seen = []
    monkeypatch.setattr(time_sync, "install", lambda times: seen.append(("install", times)))
    monkeypatch.setattr(time_sync, "remove", lambda: seen.append(("remove",)))

    assert cli_main(["time-sync", "install", "05:44:00", "05:44:30"]) == 0
    assert cli_main(["time-sync", "remove"]) == 0

    assert seen == [("install", ["05:44:00", "05:44:30"]), ("remove",)]


def test_the_command_line_reports_a_failure(monkeypatch):
    def failing(times):
        raise time_sync.TimeSyncError("refused")

    monkeypatch.setattr(time_sync, "install", failing)

    assert cli_main(["time-sync", "install", "05:44:00"]) == 1
