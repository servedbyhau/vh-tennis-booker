"""The quota read of an account, started from the app, with the process launch replaced."""

from datetime import datetime
from typing import ClassVar

import pytest

from court_booker.api import tasks


class At(datetime):
    moment = datetime(2026, 10, 2, 14, 0)

    @classmethod
    def now(cls, tz=None):
        return cls.moment


class FakeProcess:
    pid = 4321

    def __init__(self):
        self.code = None

    def poll(self):
        return self.code

    def finish(self, code=0):
        self.code = code


@pytest.fixture
def launched(monkeypatch):
    calls = []

    def launch(path, argv):
        calls.append(argv)
        return FakeProcess()

    monkeypatch.setattr(tasks, "launcher", launch)
    monkeypatch.setattr(tasks, "datetime", At)
    return calls


def add_account(client, phone="0900000079", password="x"):
    """Add a customer with one account; return the account's id."""
    customer = client.post("/api/customers", json={"name": f"An {phone}"}).json()
    account = {"phone": phone, "password": password, "label": "Căn A"}
    added = client.post(f"/api/customers/{customer['id']}/accounts", json=account).json()
    return added["accounts"][0]["id"]


def attach_account(client, index, phone="0900000079"):
    """Add an account and attach it to machine ``index``; return its id."""
    account_id = add_account(client, phone)
    assert client.put(f"/api/machines/{index}/account", json={"account_id": account_id}).is_success
    return account_id


def test_the_check_machine_reads_an_account_on_another_machine(app, client, launched):
    attach_account(client, 0)
    other = attach_account(client, 2, "0911111111")
    assert client.get("/api/machines/quota").json()["machine"] is None

    answer = client.post("/api/machines/quota", json={"account_ids": [other]})
    app.state.quota.process.finish()
    state = client.get("/api/machines/quota").json()

    assert answer.status_code == 202
    assert answer.json()["running"] is True
    assert launched == [["quota", "--account", other]]
    assert state["machine"] == 0
    assert state["items"] == [{"key": other, "state": "done", "reason": None}]
    assert (state["running"], state["exit_code"]) == (False, 0)


def test_an_account_on_no_machine_is_read_too(client, launched):
    attach_account(client, 0)
    loose = add_account(client, "0911111111")

    assert client.post("/api/machines/quota", json={"account_ids": [loose]}).status_code == 202
    assert launched == [["quota", "--account", loose]]


def test_without_an_account_of_its_own_the_check_machine_reads_all_the_same(client, launched):
    loose = add_account(client)

    assert client.post("/api/machines/quota", json={"account_ids": [loose]}).status_code == 202
    assert launched == [["quota", "--account", loose]]


def test_an_unknown_account_is_not_read(client, launched):
    attach_account(client, 0)

    answer = client.post("/api/machines/quota", json={"account_ids": ["0" * 32]})

    assert (answer.status_code, answer.json()["error"]) == (404, "not_found")
    assert launched == []


def test_an_account_without_a_saved_login_is_not_read(client, launched, monkeypatch):
    attach_account(client, 0)
    loose = add_account(client, "0911111111")
    monkeypatch.setattr(tasks.CustomerBook, "login", lambda book, account_id: None)

    answer = client.post("/api/machines/quota", json={"account_ids": [loose]})

    assert (answer.status_code, answer.json()["error"]) == (409, "no_login")
    assert launched == []


def test_several_accounts_are_read_in_one_go_the_own_first(app, client, context, launched):
    from court_booker import history
    from court_booker.events import EventKind, Reporter

    own = attach_account(client, 0)
    first = add_account(client, "0911111111")
    second = add_account(client, "0922222222")
    third = add_account(client, "0933333333")

    answer = client.post(
        "/api/machines/quota", json={"account_ids": [first, own, second, first, third]}
    )
    report = Reporter(history.History(history.connect(context.data.database)))
    report(EventKind.QUOTA_READ, account_id=own, used=2)
    report(EventKind.QUOTA_NOT_READ, account_id=first, reason="The app refused the saved login")
    going = client.get("/api/machines/quota").json()
    app.state.quota.process.finish(1)
    ended = client.get("/api/machines/quota").json()

    assert answer.status_code == 202
    assert launched == [
        ["quota", "--account", own, "--account", first, "--account", second, "--account", third]
    ]
    assert [item["state"] for item in answer.json()["items"]] == ["running", *["waiting"] * 3]
    assert [(item["key"], item["state"]) for item in going["items"]] == [
        (own, "done"), (first, "failed"), (second, "running"), (third, "waiting")
    ]  # fmt: skip
    assert going["items"][1]["reason"] == "The app refused the saved login"
    # Over: what the history does not tell takes the task's end.
    assert [item["state"] for item in ended["items"]] == ["done", "failed", "failed", "failed"]


@pytest.mark.parametrize("ids", [[], ["x"], ["0" * 32] * 51])
def test_a_quota_read_of_no_account_or_too_many_is_refused(client, launched, ids):
    answer = client.post("/api/machines/quota", json={"account_ids": ids})

    assert (answer.status_code, answer.json()["error"]) == (422, "invalid_request")
    assert launched == []


def test_a_quota_read_going_on_is_asked_to_stop(app, client, context, launched):
    own = attach_account(client, 0)
    assert client.post("/api/machines/quota/stop").status_code == 204
    assert not context.data.task_stop.exists()  # none going on: nothing asked

    client.post("/api/machines/quota", json={"account_ids": [own]})
    answer = client.post("/api/machines/quota/stop")

    assert answer.status_code == 204
    assert context.data.task_stop.exists()


def test_one_task_at_a_time_across_kinds(app, client, launched):
    own = attach_account(client, 0)
    client.post("/api/machines/quota", json={"account_ids": [own]})

    second = client.post("/api/machines/quota", json={"account_ids": [own]})

    assert (second.status_code, second.json()["error"]) == (409, "lock_held")
    assert second.json()["detail"] == "Another task is in progress: quota on MuMu 0"


@pytest.mark.parametrize("minute", [15, 50])
def test_no_quota_read_around_the_scheduled_run(client, launched, monkeypatch, minute):
    own = attach_account(client, 0)
    monkeypatch.setattr(At, "moment", datetime(2026, 10, 2, 5, minute))

    assert client.post("/api/machines/quota", json={"account_ids": [own]}).status_code == 400
    assert launched == []


class FakeMuMu:
    """MuMu as MuMuManager tells it: ``running`` instances, and what was asked."""

    running: ClassVar[set] = set()
    asked: ClassVar[list] = []

    def __init__(self, manager, index):
        self.index = index

    def is_process_started(self):
        return self.index in FakeMuMu.running

    def launch(self):
        FakeMuMu.asked.append(("launch", self.index))

    def show_window(self):
        FakeMuMu.asked.append(("show", self.index))


@pytest.fixture
def mumu(monkeypatch, tmp_path):
    FakeMuMu.running, FakeMuMu.asked = set(), []
    monkeypatch.setattr(tasks, "find_mumu_manager", lambda configured: tmp_path / "MuMu.exe")
    monkeypatch.setattr(tasks, "MuMu", FakeMuMu)
    monkeypatch.setattr(tasks, "datetime", At)
    return FakeMuMu


def test_a_machine_off_is_launched(client, mumu):
    assert client.post("/api/machines/2/open").status_code == 204
    assert mumu.asked == [("launch", 2)]


def test_a_machine_on_shows_its_window(client, mumu):
    mumu.running = {0}

    assert client.post("/api/machines/0/open").status_code == 204
    assert mumu.asked == [("show", 0)]


def test_no_machine_opens_while_a_task_uses_it(app, client, mumu, launched):
    own = attach_account(client, 0)
    client.post("/api/machines/quota", json={"account_ids": [own]})

    answer = client.post("/api/machines/1/open")

    assert (answer.status_code, answer.json()["error"]) == (409, "lock_held")
    assert mumu.asked == []


def test_no_machine_opens_around_the_scheduled_run(client, mumu, monkeypatch):
    monkeypatch.setattr(At, "moment", datetime(2026, 10, 2, 5, 50))

    assert client.post("/api/machines/0/open").status_code == 400
    assert mumu.asked == []


def test_a_machine_opens_before_the_wake_time(client, mumu, monkeypatch):
    monkeypatch.setattr(At, "moment", datetime(2026, 10, 2, 5, 20))  # it only shows MuMu

    assert client.post("/api/machines/0/open").status_code == 204


def test_without_mumumanager_nothing_opens(client, mumu, monkeypatch):
    monkeypatch.setattr(tasks, "find_mumu_manager", lambda configured: None)

    answer = client.post("/api/machines/0/open")

    assert (answer.status_code, answer.json()["error"]) == (503, "device")


@pytest.fixture
def room(monkeypatch, tmp_path):
    """MuMuManager found, and the room for one more instance as asked."""
    checked = []

    def check(manager, source):
        checked.append(source)
        return 2

    monkeypatch.setattr(tasks, "find_mumu_manager", lambda configured: tmp_path / "MuMu.exe")
    monkeypatch.setattr(tasks, "check_room", check)
    return checked


def test_a_new_machine_is_made_from_the_first(app, client, launched, room):
    answer = client.post("/api/machines/new")
    app.state.machine.process.finish()
    state = client.get("/api/machines/new").json()

    assert answer.status_code == 202
    assert launched == [["new-machine"]]
    assert room == [0]
    assert (state["machine"], state["running"], state["exit_code"]) == (0, False, 0)


def test_no_new_machine_without_room(client, launched, room, monkeypatch):
    from court_booker.new_machine import NoRoomError

    def full(manager, source):
        raise NoRoomError("3 MuMu instances need 10 GB of RAM; this PC has 8 GB")

    monkeypatch.setattr(tasks, "check_room", full)

    answer = client.post("/api/machines/new")

    assert (answer.status_code, answer.json()["error"]) == (409, "no_room")
    assert launched == []


def test_no_new_machine_while_a_task_runs(client, launched, room):
    own = attach_account(client, 0)
    assert client.post("/api/machines/quota", json={"account_ids": [own]}).status_code == 202

    answer = client.post("/api/machines/new")

    assert (answer.status_code, answer.json()["error"]) == (409, "lock_held")


def test_the_app_file_is_kept_and_installed_everywhere(app, client, context, launched):
    answer = client.post(
        "/api/app/install",
        content=b"PK\x03\x04 an app",
        headers={"Content-Type": "application/octet-stream"},
    )
    app.state.app.process.finish(2)
    state = client.get("/api/app/install").json()

    upload = context.data.root / tasks.UPLOAD_NAME
    assert answer.status_code == 202
    assert launched == [["install-app", str(upload), "--remove-file"]]
    assert upload.read_bytes() == b"PK\x03\x04 an app"
    assert (state["running"], state["exit_code"]) == (False, 2)


def test_an_empty_app_file_is_refused(client, launched):
    answer = client.post(
        "/api/app/install", content=b"", headers={"Content-Type": "application/octet-stream"}
    )

    assert (answer.status_code, answer.json()["error"]) == (400, "bad_request")
    assert launched == []


def test_the_room_for_a_new_machine_is_told(client, room):
    assert client.get("/api/machines/room").json() == {"room": True, "reason": None}


def test_a_pc_without_room_says_why(client, room, monkeypatch):
    from court_booker.new_machine import NoRoomError

    def full(manager, source):
        raise NoRoomError("needs 40 GB of disk", reason="disk")

    monkeypatch.setattr(tasks, "check_room", full)

    assert client.get("/api/machines/room").json() == {"room": False, "reason": "disk"}
