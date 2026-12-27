"""The customer routes: what they change, refuse, and answer of a login."""

import contextlib
import json
import os
from datetime import date, datetime, timedelta

import pytest

from court_booker.credentials import CredentialError, Login, MemoryStore
from court_booker.customers import CustomerBook
from court_booker.history import connect
from court_booker.lock import RunLock

ACCOUNT = {"phone": "0900000079", "password": "mat-khau-bi-mat", "label": "Căn A"}


@pytest.fixture
def customer(client):
    return client.post("/api/customers", json={"name": "An"}).json()


@pytest.fixture
def account(client, customer):
    url = f"/api/customers/{customer['id']}/accounts"
    return client.post(url, json=ACCOUNT).json()["accounts"][0]


@pytest.fixture
def running(context, monkeypatch):
    """Let a run hold the lock."""
    lock = RunLock(context.data.lock)
    holder = type("Holder", (), {"describe": lambda self: f"scheduled (pid {os.getpid()})"})()
    monkeypatch.setattr(RunLock, "running_holder", lambda self: holder)
    return lock


def attach(client, account, index):
    return client.put(f"/api/machines/{index}/account", json={"account_id": account["id"]})


def test_there_are_no_customers_at_first(client):
    assert client.get("/api/customers").json() == []


def test_a_customer_and_their_account_answer_their_phone_but_no_password(
    client, customer, saved_logins
):
    reply = client.post(f"/api/customers/{customer['id']}/accounts", json=ACCOUNT)

    assert reply.status_code == 201
    (shown,) = reply.json()["accounts"]
    assert (shown["phone"], shown["label"], shown["device"]) == (ACCOUNT["phone"], "Căn A", None)
    listed = client.get("/api/customers")
    assert listed.json() == [reply.json()]
    for text in (reply.text, listed.text):
        assert ACCOUNT["password"] not in text
    assert saved_logins.read(shown["id"]) == Login("0900000079", "mat-khau-bi-mat")


def test_a_customer_is_changed_and_removed(client, customer, account):
    url = f"/api/customers/{customer['id']}"
    fields = {"representative": "An", "contact": "Zalo An", "note": "ghi chú"}
    reply = client.put(url, json={"name": "  Nhóm An ", **fields})
    shown = reply.json()
    assert shown["name"] == "Nhóm An"
    assert {key: shown[key] for key in fields} == fields
    assert len(reply.json()["accounts"]) == 1
    assert client.delete(url).status_code == 204
    assert client.get("/api/customers").json() == []
    assert client.delete(url).json()["error"] == "not_found"


def test_an_account_takes_a_label_and_a_password(client, account, saved_logins):
    attach(client, account, 2)
    url = f"/api/customer-accounts/{account['id']}"
    reply = client.put(url, json={"label": "Căn B", "password": "moi"})
    assert reply.json()["accounts"][0]["label"] == "Căn B"
    assert "moi" not in reply.text
    assert saved_logins.read(2).password == "moi"


def test_the_login_is_answered_whole_to_the_form_alone(client, account, saved_logins):
    url = f"/api/customer-accounts/{account['id']}/login"
    reply = client.get(url)
    assert reply.json() == {"phone": ACCOUNT["phone"], "password": ACCOUNT["password"]}
    assert reply.headers["cache-control"] == "no-store"
    assert client.get(url, headers={"Origin": "https://example.com"}).status_code == 403
    assert client.get(url, headers={"Host": "example.com"}).status_code == 403

    saved_logins.delete(account["id"])
    assert client.get(url).json() == {"phone": None, "password": None}
    unknown = client.get(f"/api/customer-accounts/{'0' * 32}/login")
    assert (unknown.status_code, unknown.json()["error"]) == (404, "not_found")


def test_an_account_takes_another_phone_number(client, customer, account, saved_logins):
    attach(client, account, 2)
    url = f"/api/customer-accounts/{account['id']}"
    reply = client.put(url, json={"label": "Căn A", "phone": "0900000080"})
    (shown,) = reply.json()["accounts"]
    assert (shown["phone"], shown["device"]) == ("0900000080", 2)
    assert saved_logins.read(2) == Login("0900000080", ACCOUNT["password"])

    other = client.post(f"/api/customers/{customer['id']}/accounts", json=ACCOUNT)
    taken = client.put(
        f"/api/customer-accounts/{other.json()['accounts'][1]['id']}",
        json={"label": "", "phone": "0900000080"},
    )
    assert (taken.status_code, taken.json()["error"]) == (409, "phone_taken")
    assert client.put(url, json={"label": "", "phone": "090000008"}).status_code == 422


def test_an_account_is_attached_and_detached(client, account, saved_logins):
    reply = attach(client, account, 1)
    assert reply.status_code == 200
    assert reply.json()["accounts"][0]["device"] == 1
    assert saved_logins.read(1).phone == ACCOUNT["phone"]
    assert client.delete("/api/machines/1/account").status_code == 204
    assert client.get("/api/customers").json()[0]["accounts"][0]["device"] is None
    assert saved_logins.read(1) is None


def test_an_attached_account_moves_but_is_not_removed(client, customer, account):
    attach(client, account, 1)
    assert attach(client, account, 2).json()["accounts"][0]["device"] == 2
    refused = [
        client.delete(f"/api/customer-accounts/{account['id']}"),
        client.delete(f"/api/customers/{customer['id']}"),
    ]
    assert {(reply.status_code, reply.json()["error"]) for reply in refused} == {
        (409, "account_attached")
    }


def test_what_is_attached_is_removed_when_asked(client, customer, account, saved_logins):
    attach(client, account, 1)
    url = f"/api/customer-accounts/{account['id']}"
    assert client.delete(url, params={"detach": True}).status_code == 204
    assert saved_logins.read(1) is None

    client.post(f"/api/customers/{customer['id']}/accounts", json=ACCOUNT)
    other = client.get("/api/customers").json()[0]["accounts"][0]
    attach(client, other, 2)
    reply = client.delete(f"/api/customers/{customer['id']}", params={"detach": True})
    assert reply.status_code == 204
    assert saved_logins.logins == {}


def test_a_phone_number_is_taken_once(client, account):
    other = client.post("/api/customers", json={"name": "Bình"}).json()
    reply = client.post(f"/api/customers/{other['id']}/accounts", json=ACCOUNT)
    assert (reply.status_code, reply.json()["error"]) == (409, "phone_taken")
    assert ACCOUNT["phone"] not in reply.text


def test_nothing_of_a_machine_changes_while_a_run_goes_on(client, account, saved_logins, running):
    url = f"/api/customer-accounts/{account['id']}"
    refused = [
        attach(client, account, 1),
        client.delete("/api/machines/1/account"),
        client.put(url, json={"label": "", "password": "moi"}),
        client.put(url, json={"label": "", "phone": "0900000080"}),
        client.delete(url, params={"detach": True}),
    ]
    assert {(reply.status_code, reply.json()["error"]) for reply in refused} == {(409, "lock_held")}
    assert saved_logins.read(1) is None
    assert client.put(url, json={"label": "Căn B"}).status_code == 200  # no login in it


@pytest.mark.parametrize(
    "body",
    [
        {"phone": "090000007", "password": "x"},
        {"phone": "9000000079", "password": "x"},
        {"phone": "0900000079", "password": ""},
        {"phone": "0900000079"},
        {**ACCOUNT, "extra": True},
        {**ACCOUNT, "label": "x" * 61},
    ],
)
def test_an_invalid_account_is_refused_without_echoing_it(client, customer, body):
    reply = client.post(f"/api/customers/{customer['id']}/accounts", json=body)
    assert reply.status_code == 422
    assert reply.json()["error"] == "invalid_request"
    if body.get("password"):
        assert body["password"] not in reply.text or body["password"] == "x"


@pytest.mark.parametrize("name", ["", "   ", "x" * 61])
def test_a_customer_needs_a_name(client, name):
    assert client.post("/api/customers", json={"name": name}).status_code == 422


def test_an_unknown_id_answers_not_found(client):
    unknown = "0" * 32
    assert client.put(f"/api/customers/{unknown}", json={"name": "An"}).status_code == 404
    assert client.delete(f"/api/customer-accounts/{unknown}").status_code == 404
    assert attach(client, {"id": unknown}, 0).status_code == 404
    assert client.delete("/api/customer-accounts/1").status_code == 422


def test_a_vault_that_refuses_answers_credentials(client, customer, saved_logins, monkeypatch):
    def refuse(key, login):
        raise CredentialError("Windows could not keep the login (error 5)")

    monkeypatch.setattr(saved_logins, "save", refuse)
    reply = client.post(f"/api/customers/{customer['id']}/accounts", json=ACCOUNT)
    assert (reply.status_code, reply.json()["error"]) == (503, "credentials")


def read_quota(context, account_id, month, used, sport="tennis", read_at="06:03", pending=None):
    """Record a run with ``account_id`` that read the quota, as runs do (court_booker.quota);
    ``pending`` only when given, as reads before 2026-12-14 do not have it."""
    utility = {"tennis": "Sân Tennis", "pickleball": "Sân Pickleball", None: "Sân Tennis"}[sport]
    data = {"moment": "after", "utility": utility, "month": month, "used": used}
    data.update(month_limit=8, play_date=f"{month}-26", day_used=1, day_limit=2, left=1)
    if sport is not None:  # reads before 2026-11-24 do not have it
        data["sport"] = sport
    if pending is not None:
        data["pending"] = pending
    with contextlib.closing(connect(context.data.database)) as db, db:
        run = db.execute(
            "INSERT INTO runs (trigger, dry_run, version, started_at, status, account_id)"
            " VALUES ('scheduled', 0, 'x', ?, 'success', ?)",
            (f"{month}-24T05:45:00.000", account_id),
        ).lastrowid
        db.execute(
            "INSERT INTO events (run_id, time, category, kind, data)"
            " VALUES (?, ?, 'step', 'quota_read', ?)",
            (run, f"{month}-24T{read_at}:10.000", json.dumps(data, ensure_ascii=False)),
        )


def reading(utility, sport, month, used):
    return {
        "utility": utility,
        "sport": sport,
        "month": month,
        "used": used,
        "month_limit": 8,
        "pending": None,
        "read_at": f"{month}-24T06:03:10.000",
    }


def test_an_account_shows_its_last_quota_read_of_each_sport_and_month(client, context, account):
    this = date.today().isoformat()[:7]
    following = (date.today().replace(day=28) + timedelta(days=7)).isoformat()[:7]
    read_quota(context, account["id"], this, 6, read_at="05:46")
    read_quota(context, account["id"], this, 7)
    read_quota(context, account["id"], this, 2, sport="pickleball")
    read_quota(context, account["id"], following, 1)  # the next month, booked from its eve
    read_quota(context, account["id"], "2020-01", 8)  # gone by: no longer of use
    read_quota(context, None, this, 8)  # a machine without an account chosen

    (shown,) = client.get("/api/customers").json()[0]["accounts"]

    assert shown["quota"] == [
        reading("Sân Tennis", "tennis", this, 7),
        reading("Sân Pickleball", "pickleball", this, 2),
        reading("Sân Tennis", "tennis", following, 1),
    ]


@pytest.fixture
def next_play_month(monkeypatch):
    """Let the next run book for a day of a month, ``YYYY-MM``, this one: the lock's month."""
    import court_booker.api.customers as customers_api

    month = date.today().isoformat()[:7]
    day = date.fromisoformat(f"{month}-15")
    monkeypatch.setattr(customers_api, "next_play_date", lambda now, config: day)
    return month


@pytest.mark.parametrize(
    ("used", "pending", "lock"),
    [(8, 2, "held"), (8, None, "held"), (8, 0, "used_up")],
)
def test_an_account_with_no_booking_left_is_not_chosen(
    client, context, account, next_play_month, used, pending, lock
):
    read_quota(context, account["id"], next_play_month, used, pending=pending)

    reply = attach(client, account, 1)

    assert (reply.status_code, reply.json()["error"]) == (409, "account_locked")
    assert f"({lock})" in reply.json()["detail"]
    assert client.get("/api/customers").json()[0]["accounts"][0]["device"] is None


@pytest.mark.parametrize(
    ("month_shift", "sport", "used"),
    [(0, "tennis", 7), (0, "pickleball", 8), (1, "tennis", 8)],
)
def test_an_account_with_bookings_left_for_the_machine_is_chosen(
    client, context, account, next_play_month, month_shift, sport, used
):
    """Left that month, used up in another sport, or in another month: chosen."""
    month = next_play_month
    if month_shift:
        month = (date.fromisoformat(f"{month}-28") + timedelta(days=7)).isoformat()[:7]
    read_quota(context, account["id"], month, used, sport=sport, pending=0)

    assert attach(client, account, 1).status_code == 200


def test_a_read_shows_what_may_still_be_cancelled(client, context, account):
    month = date.today().isoformat()[:7]
    read_quota(context, account["id"], month, 8, pending=2)

    (shown,) = client.get("/api/customers").json()[0]["accounts"]

    assert shown["quota"][0]["pending"] == 2


def test_a_quota_read_after_a_cancel_counts_for_the_account_it_names(client, context, account):
    """A cancel is no run (court_booker.cancel): its reading names the account itself."""
    month = date.today().isoformat()[:7]
    read_quota(context, account["id"], month, 5)
    data = {"moment": "cancel", "utility": "Sân Tennis", "month": month, "used": 4}
    data.update(month_limit=8, play_date=f"{month}-26", day_used=0, day_limit=2, left=2)
    data.update(sport="tennis", account_id=account["id"])
    unnamed = {**data, "used": 1}
    del unnamed["account_id"]
    with contextlib.closing(connect(context.data.database)) as db, db:
        for fields, second in ((data, "11"), (unnamed, "12")):
            db.execute(
                "INSERT INTO events (run_id, time, category, kind, data)"
                " VALUES (NULL, ?, 'step', 'quota_read', ?)",
                (f"{month}-24T14:{second}:00.000", json.dumps(fields, ensure_ascii=False)),
            )

    (shown,) = client.get("/api/customers").json()[0]["accounts"]

    assert [(q["used"], q["read_at"]) for q in shown["quota"]] == [(4, f"{month}-24T14:11:00.000")]


def test_a_read_before_the_sport_was_recorded_has_none(client, context, account):
    read_quota(context, account["id"], date.today().isoformat()[:7], 3, sport=None)

    (shown,) = client.get("/api/customers").json()[0]["accounts"]

    assert shown["quota"][0]["sport"] is None


def test_an_account_never_read_shows_no_quota(client, account):
    assert account["quota"] == []


def not_read(context, account_id, time, reason="MuMu 0 did not answer"):
    """Record an evening read of ``account_id`` that failed, as machine tasks do."""
    data = {"account_id": account_id, "reason": reason}
    with contextlib.closing(connect(context.data.database)) as db, db:
        db.execute(
            "INSERT INTO events (run_id, time, category, kind, data)"
            " VALUES (NULL, ?, 'step', 'quota_not_read', ?)",
            (time, json.dumps(data)),
        )


def test_an_account_shows_when_its_page_was_read_and_a_read_that_failed_after(
    client, context, account
):
    month = date.today().isoformat()[:7]
    not_read(context, account["id"], f"{month}-23T21:05:00.000")  # before the read: of no use
    read_quota(context, account["id"], month, 5)
    not_read(context, account["id"], f"{month}-24T21:05:00.000")

    (shown,) = client.get("/api/customers").json()[0]["accounts"]

    assert shown["read_at"] == f"{month}-24T06:03:10.000"
    assert (shown["not_read_at"], shown["not_read_reason"]) == (
        f"{month}-24T21:05:00.000",
        "MuMu 0 did not answer",
    )


def test_an_account_shows_its_refused_login_until_it_is_saved_again(client, context, account):
    with contextlib.closing(connect(context.data.database)) as db:
        CustomerBook(db, MemoryStore()).refuse(account["id"], datetime(2026, 12, 27, 1, 9, 20))

    (shown,) = client.get("/api/customers").json()[0]["accounts"]
    assert shown["login_refused_at"] == "2026-12-27T01:09:20"

    changed = client.put(
        f"/api/customer-accounts/{account['id']}", json={"label": "", "password": "new"}
    )
    assert changed.status_code == 200
    assert changed.json()["accounts"][0]["login_refused_at"] is None


def test_a_read_whole_clears_the_failed_one_before(client, context, account):
    month = date.today().isoformat()[:7]
    not_read(context, account["id"], f"{month}-23T21:05:00.000")
    read_quota(context, account["id"], month, 5)

    (shown,) = client.get("/api/customers").json()[0]["accounts"]

    assert (shown["not_read_at"], shown["not_read_reason"]) == (None, None)


def test_an_account_never_read_has_no_read_time(client, context, account):
    not_read(context, account["id"], "2026-12-01T21:05:00.000", reason="")

    (shown,) = client.get("/api/customers").json()[0]["accounts"]

    assert (shown["read_at"], shown["not_read_at"]) == (None, "2026-12-01T21:05:00.000")
