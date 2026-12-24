import io
import json
import subprocess
import zipfile
from datetime import datetime

import pytest

from court_booker import history, processes
from court_booker.api import tasks
from court_booker.engine import engine_command
from court_booker.lock import Holder
from court_booker.tickets import Ticket

PNG = b"\x89PNG\r\n\x1a\nmade up"


@pytest.fixture
def save(context):
    """Return a function that records tickets of a MuMu instance, as a run does."""

    def record(device, *tickets, photos=None, holder=None):
        store = history.History(history.connect(context.data.database))
        if holder is not None:
            store.set_holder(holder)
        store.save_tickets(device, tickets, photos or {}, datetime(2026, 10, 1, 6, 1, 12))
        store.close()

    return record


def ticket(code="1234567", play_date="2026-10-03", slot="08:00 - 09:00", status="Đã đăng ký"):
    return Ticket(
        code, "Sân Tennis", "S6 - Sân tennis", play_date, slot, status, "2026-10-01T06:00"
    )


def add_photo(context, name, data=PNG):
    context.data.tickets.mkdir(parents=True, exist_ok=True)
    (context.data.tickets / name).write_bytes(data)


def test_no_tickets_yet(client):
    assert client.get("/api/tickets").json() == []


def test_a_ticket_comes_with_what_the_app_showed(client, context, save):
    save(1, ticket(), photos={"1234567": "1234567.png"})
    add_photo(context, "1234567.png")
    assert client.get("/api/tickets").json() == [
        {
            "code": "1234567",
            "device": 1,
            "customer": None,
            "account_id": None,
            "account": None,
            "court": "S6 - Sân tennis",
            "play_date": "2026-10-03",
            "slot": "08:00 - 09:00",
            "status": "registered",
            "status_text": "Đã đăng ký",
            "created_at": "2026-10-01T06:00",
            "seen_at": "2026-10-01T06:01:12.000",
            "has_photo": True,
            "sport": "tennis",
            "sent_at": None,
            "machine": 1,
        }
    ]


def test_a_ticket_is_marked_sent_and_stays_so_when_read_again(client, save):
    save(1, ticket())

    marked = client.put("/api/tickets/1234567/sent", json={"sent": True})
    save(1, ticket(status="Đã sử dụng"))  # a later run reads it again
    (listed,) = client.get("/api/tickets").json()
    unmarked = client.put("/api/tickets/1234567/sent", json={"sent": False})

    assert marked.status_code == 204
    assert listed["sent_at"] is not None
    assert listed["status_text"] == "Đã sử dụng"
    assert unmarked.status_code == 204
    assert client.get("/api/tickets").json()[0]["sent_at"] is None


def test_a_ticket_played_or_not_shows_so(client, context, save):
    save(1, ticket("11", status="Đã sử dụng"), ticket("22", status="Không sử dụng"))
    db = history.connect(context.data.database)
    with db:  # recorded before these statuses were known here
        db.execute("UPDATE tickets SET status = 'other'")
    db.close()

    listed = {item["code"]: item["status"] for item in client.get("/api/tickets").json()}

    assert listed == {"11": "used", "22": "unused"}


def test_a_ticket_taken_off_the_list_stays_off_when_read_again(client, save):
    save(1, ticket("11", status="Đã huỷ"), ticket("22"))

    answer = client.delete("/api/tickets/11")
    save(1, ticket("11", status="Đã huỷ"))  # a later read sees it again

    assert answer.status_code == 204
    assert [item["code"] for item in client.get("/api/tickets").json()] == ["22"]


def test_an_unknown_ticket_is_not_taken_off(client):
    answer = client.delete("/api/tickets/7654321")

    assert (answer.status_code, answer.json()["error"]) == (404, "not_found")


def test_an_unknown_ticket_is_not_marked(client):
    answer = client.put("/api/tickets/7654321/sent", json={"sent": True})

    assert (answer.status_code, answer.json()["error"]) == (404, "not_found")


def test_every_machine_s_tickets_come_together(client, save):
    save(1, ticket("11"), ticket("22", "2026-10-02"))
    save(2, ticket("33", slot="07:00 - 08:00"), ticket("44", status="Đã huỷ"))
    listed = client.get("/api/tickets").json()
    assert [(item["code"], item["device"]) for item in listed] == [
        ("33", 2),
        ("11", 1),
        ("44", 2),
        ("22", 1),
    ]
    assert [item["status"] for item in listed if item["code"] == "44"] == ["cancelled"]
    later = client.get("/api/tickets", params={"since": "2026-10-03", "limit": 2}).json()
    assert [item["code"] for item in later] == ["33", "11"]


def test_a_month_s_tickets_come_alone(client, save):
    save(1, ticket("09", "2026-09-30"), ticket("10", "2026-10-01"), ticket("31", "2026-10-31"))
    save(1, ticket("11", "2026-11-01"))
    listed = client.get("/api/tickets", params={"month": "2026-10"}).json()
    assert [item["code"] for item in listed] == ["31", "10"]


@pytest.mark.parametrize(
    "params", [{"since": "3/10"}, {"month": "2026-13"}, {"limit": 0}, {"limit": 99999}]
)
def test_a_query_out_of_bounds_is_refused(client, params):
    answer = client.get("/api/tickets", params=params)
    assert (answer.status_code, answer.json()["error"]) == (422, "invalid_request")


def test_a_picture_is_served(client, context, save):
    save(1, ticket(), photos={"1234567": "1234567.png"})
    add_photo(context, "1234567.png")
    answer = client.get("/api/tickets/1234567/photo")
    assert answer.status_code == 200
    assert answer.content == PNG
    assert answer.headers["content-type"] == "image/png"
    assert answer.headers["cache-control"] == "no-cache"


def test_the_pictures_of_several_tickets_come_in_a_zip(client, context, save):
    save(
        1,
        ticket(),
        ticket("7654321", slot="09:00 - 10:00"),
        ticket("1111111"),
        photos={"1234567": "1234567.png", "7654321": "7654321.png"},
    )
    add_photo(context, "1234567.png")
    add_photo(context, "7654321.png", b"other")

    answer = client.get("/api/tickets/photos", params={"code": ["1234567", "7654321", "1111111"]})

    assert answer.status_code == 200
    assert answer.headers["content-type"] == "application/zip"
    assert "attachment" in answer.headers["content-disposition"]
    archive = zipfile.ZipFile(io.BytesIO(answer.content))
    assert sorted(archive.namelist()) == [
        "2026-10-03 08h00-09h00 S6 - Sân tennis 1234567.png",
        "2026-10-03 09h00-10h00 S6 - Sân tennis 7654321.png",
    ]  # the one without a picture is left out
    assert archive.read("2026-10-03 09h00-10h00 S6 - Sân tennis 7654321.png") == b"other"


@pytest.mark.parametrize("params", [{"code": ["1234567"]}, {"code": ["abc"]}, {}])
def test_no_zip_without_a_picture_or_a_code(client, save, params):
    save(1, ticket())

    answer = client.get("/api/tickets/photos", params=params)

    assert answer.status_code in (404, 422)


def test_a_picture_deleted_since_is_not_found(client, save):
    save(1, ticket(), photos={"1234567": "1234567.png"})
    assert [item["has_photo"] for item in client.get("/api/tickets").json()] == [False]
    answer = client.get("/api/tickets/1234567/photo")
    assert (answer.status_code, answer.json()["error"]) == (404, "not_found")


def test_a_ticket_without_a_picture_is_not_found(client, save):
    save(1, ticket())
    assert client.get("/api/tickets/1234567/photo").status_code == 404
    assert client.get("/api/tickets/99/photo").status_code == 404


@pytest.mark.parametrize("code", ["..%5Cbooker", "abc", "1" * 21])
def test_only_a_code_names_a_picture(client, code):
    assert client.get(f"/api/tickets/{code}/photo").status_code in (404, 422)


def test_a_picture_is_served_from_its_folder_only(client, context, save):
    """Whatever the database holds, no other file of the PC is answered."""
    secret = context.data.root / "config.toml"
    secret.parent.mkdir(parents=True, exist_ok=True)
    secret.write_text("secret", encoding="utf-8")
    save(1, ticket(), photos={"1234567": "../config.toml"})
    assert client.get("/api/tickets/1234567/photo").status_code == 404


class At(datetime):
    moment = datetime(2026, 10, 2, 14, 0)

    @classmethod
    def now(cls, tz=None):
        return cls.moment


class FakeProcess:
    """A cancel that runs until ``finish`` is called."""

    pid = 4321

    def __init__(self):
        self.code = None

    def poll(self):
        return self.code

    def finish(self, code=0):
        self.code = code


@pytest.fixture
def launched(monkeypatch):
    """Record the cancels started instead of starting processes; the time is 14:00."""
    calls = []

    def launch(path, argv):
        calls.append((path, argv))
        return FakeProcess()

    monkeypatch.setattr(tasks, "launcher", launch)
    monkeypatch.setattr(tasks, "datetime", At)
    return calls


def attach_account(client, index, phone="0900000079"):
    """Add a customer's account and attach it to MuMu instance ``index``; return its id."""
    customer = client.post("/api/customers", json={"name": f"An {phone}"}).json()
    account = {"phone": phone, "password": "x", "label": "Căn A"}
    added = client.post(f"/api/customers/{customer['id']}/accounts", json=account).json()
    account_id = added["accounts"][0]["id"]
    if index is not None:
        assert client.put(
            f"/api/machines/{index}/account", json={"account_id": account_id}
        ).is_success
    return account_id


def test_a_ticket_is_cancelled_by_the_check_machine(client, context, save, launched):
    attach_account(client, 0)
    account_id = attach_account(client, 2, "0911111111")
    save(1, ticket(), holder=history.Holder(account_id, "An", "Căn A"))

    (listed,) = client.get("/api/tickets").json()
    answer = client.post("/api/tickets/1234567/cancel")

    assert listed["machine"] == 0  # the check machine logs its account in
    assert answer.status_code == 202
    assert answer.json() == {
        "code": "1234567",
        "account_id": account_id,
        "items": [{"key": "1234567", "state": "running", "reason": None}],
        "machine": 0,
        "started_at": "2026-10-02T14:00:00",
        "running": True,
        "exit_code": None,
    }
    # The cancel finds the ticket's account in the history.
    assert launched == [(context.config_path.resolve(), ["cancel", "1234567"])]


def test_a_ticket_of_an_account_on_no_machine_is_cancelled_too(client, save, launched):
    attach_account(client, 0)
    account_id = attach_account(client, None, "0911111111")
    save(1, ticket(), holder=history.Holder(account_id, "An", "Căn A"))

    assert client.post("/api/tickets/1234567/cancel").status_code == 202
    assert launched[0][1] == ["cancel", "1234567"]


def test_a_ticket_read_without_a_chosen_account_is_cancelled_where_it_was_read(
    client, save, launched
):
    save(2, ticket())

    (listed,) = client.get("/api/tickets").json()

    assert listed["machine"] == 2
    assert client.post("/api/tickets/1234567/cancel").status_code == 202
    assert launched[0][1] == ["cancel", "1234567", "--instance", "2"]


def test_several_tickets_are_cancelled_in_one_go_each_account_s_together(
    app, client, context, save, launched
):
    from court_booker.events import EventKind, Reporter

    own = attach_account(client, 0)
    other = attach_account(client, 2, "0911111111")
    theirs = history.Holder(other, "Bo", "Căn B")
    save(1, ticket("1000001"), ticket("1000003", slot="10:00 - 11:00"), holder=theirs)
    save(0, ticket("1000002", slot="09:00 - 10:00"), holder=history.Holder(own, "An", "Căn A"))

    answer = client.post("/api/tickets/cancel", json={"codes": ["1000001", "1000002", "1000003"]})
    report = Reporter(history.History(history.connect(context.data.database)))
    report(EventKind.TICKET_CANCELLED, code="1000002")
    report(EventKind.TICKET_NOT_CANCELLED, code="1000001", reason="Ticket 1000001 still reads")
    going = client.get("/api/tickets/cancel").json()
    app.state.cancel.process.finish(1)
    ended = client.get("/api/tickets/cancel").json()

    assert answer.status_code == 202
    assert answer.json()["code"] is None  # no one ticket's: the dialog of one tells nothing
    # The machine's own account's first, as it is logged in with it.
    assert launched[0][1] == ["cancel", "1000002", "1000001", "1000003"]
    assert [(item["key"], item["state"]) for item in going["items"]] == [
        ("1000002", "done"), ("1000001", "failed"), ("1000003", "running")
    ]  # fmt: skip
    assert going["items"][1]["reason"] == "Ticket 1000001 still reads"
    assert [item["state"] for item in ended["items"]] == ["done", "failed", "failed"]


def test_tickets_only_different_machines_cancel_are_not_cancelled_together(client, save, launched):
    save(1, ticket("1000001"))
    save(2, ticket("1000002"))

    answer = client.post("/api/tickets/cancel", json={"codes": ["1000001", "1000002"]})

    assert (answer.status_code, answer.json()["error"]) == (409, "many_machines")
    assert launched == []


@pytest.mark.parametrize("codes", [[], ["abc"], [str(1000000 + n) for n in range(21)]])
def test_a_cancel_of_no_ticket_or_too_many_is_refused(client, launched, codes):
    answer = client.post("/api/tickets/cancel", json={"codes": codes})

    assert (answer.status_code, answer.json()["error"]) == (422, "invalid_request")
    assert launched == []


def test_a_cancel_going_on_is_asked_to_stop(client, context, save, launched):
    assert client.post("/api/tickets/cancel/stop").status_code == 204
    assert not context.data.task_stop.exists()  # none going on: nothing asked
    save(0, ticket())

    client.post("/api/tickets/cancel", json={"codes": ["1234567"]})
    answer = client.post("/api/tickets/cancel/stop")

    assert answer.status_code == 204
    assert context.data.task_stop.exists()


def test_a_ticket_of_the_first_machine_needs_no_instance(client, save, launched):
    save(0, ticket())  # read without a chosen account: its own machine cancels it

    assert client.post("/api/tickets/1234567/cancel").status_code == 202
    assert launched[0][1] == ["cancel", "1234567"]


def test_the_cancel_started_last_tells_how_it_ended(app, client, save, launched):
    assert client.get("/api/tickets/cancel").json()["code"] is None
    save(1, ticket())
    client.post("/api/tickets/1234567/cancel")

    app.state.cancel.process.finish(1)
    state = client.get("/api/tickets/cancel").json()

    assert (state["code"], state["running"], state["exit_code"]) == ("1234567", False, 1)


def test_without_an_account_of_its_own_the_check_machine_cancels_all_the_same(
    client, save, launched
):
    account_id = attach_account(client, 2)
    save(1, ticket(), holder=history.Holder(account_id, "An", "Căn A"))

    assert client.post("/api/tickets/1234567/cancel").status_code == 202
    assert launched[0][1] == ["cancel", "1234567"]


def test_a_ticket_of_a_removed_account_is_not_cancelled(client, save, launched):
    attach_account(client, 0)
    save(1, ticket(), holder=history.Holder("0" * 32, "An", "Căn A"))

    answer = client.post("/api/tickets/1234567/cancel")

    assert (answer.status_code, answer.json()["error"]) == (404, "not_found")
    assert launched == []


@pytest.mark.parametrize(
    ("code", "status", "error"),
    [("1234567", 409, "ticket_cancelled"), ("7654321", 404, "not_found")],
)
def test_a_ticket_cancelled_or_unknown_is_refused(client, save, launched, code, status, error):
    save(1, ticket(status="Đã huỷ"))

    answer = client.post(f"/api/tickets/{code}/cancel")

    assert (answer.status_code, answer.json()["error"]) == (status, error)
    assert launched == []


def test_no_cancel_around_the_scheduled_run(client, save, launched, monkeypatch):
    monkeypatch.setattr(At, "moment", datetime(2026, 10, 2, 5, 50))
    save(1, ticket())

    assert client.post("/api/tickets/1234567/cancel").status_code == 400
    assert launched == []


@pytest.mark.parametrize("lock", ["run.lock", "run-mumu1.lock"])
def test_no_cancel_while_a_run_uses_the_machine(client, context, save, launched, lock):
    save(1, ticket())
    context.data.ensure()
    pid, started = processes.current()
    holder = Holder(pid, started, "scheduled", "2026-10-02T13:59:00")
    (context.data.root / lock).write_text(json.dumps(vars(holder)), encoding="utf-8")

    answer = client.post("/api/tickets/1234567/cancel")

    assert (answer.status_code, answer.json()["error"]) == (409, "lock_held")
    assert launched == []


def test_one_cancel_at_a_time(app, client, save, launched):
    save(1, ticket("11"), ticket("22"))
    client.post("/api/tickets/11/cancel")

    second = client.post("/api/tickets/22/cancel")
    app.state.cancel.process.finish()
    after = client.post("/api/tickets/22/cancel")

    assert (second.status_code, after.status_code) == (409, 202)


def test_launch_starts_the_task_command(monkeypatch, tmp_path):
    started = []
    monkeypatch.setattr(subprocess, "Popen", lambda argv, **options: started.append(argv))

    tasks.launch(tmp_path / "config.toml", ["cancel", "1234567", "--instance", "2"])

    path = str(tmp_path / "config.toml")
    assert started == [
        [*engine_command(), "cancel", "1234567", "--instance", "2", "--config", path],
    ]


def test_an_account_month_comes_with_each_status_its_tickets_took(client, context, save):
    account_id = attach_account(client, None)
    holder = history.Holder(account_id, "An", "Căn A")
    save(1, ticket("1", "2026-10-03"), ticket("2", "2026-10-04"), holder=holder)
    store = history.History(history.connect(context.data.database))
    store.set_holder(holder)
    store.save_tickets(1, [ticket("1", "2026-10-03", status="Đã huỷ")], {}, datetime(2026, 10, 2))
    store.close()
    save(1, ticket("3", "2026-11-01"), holder=holder)  # another month
    save(1, ticket("4", "2026-10-05"))  # no account known

    month = client.get(f"/api/customer-accounts/{account_id}/tickets?month=2026-10").json()

    assert [(t["code"], t["status"]) for t in month] == [("1", "cancelled"), ("2", "registered")]
    assert [(c["status_from"], c["status"], c["seen_at"]) for c in month[0]["changes"]] == [
        (None, "registered", "2026-10-01T06:01:12.000"),
        ("registered", "cancelled", "2026-10-02T00:00:00.000"),
    ]
    assert month[0]["utility"] == "Sân Tennis"


def test_the_month_of_an_unknown_account_or_month_is_refused(client):
    account_id = attach_account(client, None)
    unknown = client.get(f"/api/customer-accounts/{'0' * 32}/tickets")
    wrong = client.get(f"/api/customer-accounts/{account_id}/tickets?month=2026-13")

    assert (unknown.status_code, wrong.status_code) == (404, 422)
    assert client.get(f"/api/customer-accounts/{account_id}/tickets").json() == []
