"""Tests for the time-sync route; elevation is faked, so Windows never asks."""

import pytest

from court_booker import time_sync


@pytest.fixture
def elevated(monkeypatch):
    """Answer every elevated command with exit code 0, recording it."""
    asked = []

    def elevate(argv, timeout):
        asked.append(list(argv[-3:]) if "install" in argv else list(argv[-2:]))
        return 0

    monkeypatch.setattr(time_sync, "run_elevated", elevate)
    return asked


def test_it_is_off_at_first(client):
    assert client.get("/api/time-sync").json() == {"on": False, "times": []}


def test_on_sets_the_clock_before_the_wake_then_off_removes_it(client, elevated, context):
    response = client.put("/api/time-sync", json={"on": True})

    assert response.json() == {"on": True, "times": ["05:44:00", "05:44:30"]}
    assert client.get("/api/time-sync").json()["on"] is True
    assert elevated == [["install", "05:44:00", "05:44:30"]]

    assert client.put("/api/time-sync", json={"on": False}).json() == {"on": False, "times": []}
    assert not context.data.time_sync.exists()
    events = client.get("/api/events").json()
    assert [event["data"].get("changed") for event in events[:2]] == [["time_sync"]] * 2


def test_declined_rights_are_told_and_change_nothing(client, monkeypatch):
    def declined(argv, timeout):
        raise time_sync.TimeSyncDeclinedError("Administrator rights were not given")

    monkeypatch.setattr(time_sync, "run_elevated", declined)

    response = client.put("/api/time-sync", json={"on": True})

    assert response.status_code == 409
    assert response.json()["error"] == "time_sync_declined"
    assert client.get("/api/time-sync").json()["on"] is False


def test_a_failed_setup_is_told(client, monkeypatch):
    monkeypatch.setattr(time_sync, "run_elevated", lambda argv, timeout: 1)

    response = client.put("/api/time-sync", json={"on": True})

    assert response.status_code == 503
    assert response.json()["error"] == "time_sync"


def test_unknown_fields_are_refused(client):
    assert client.put("/api/time-sync", json={"on": True, "at": "05:00"}).status_code == 422
