"""Tests for the saved logins the app refused."""

import sqlite3
from datetime import datetime

from court_booker.config import Config
from court_booker.credentials import Login, MemoryStore
from court_booker.customers import CustomerBook
from court_booker.history import Holder, connect
from court_booker.notify import format_login_refused
from court_booker.refusals import Refusals, windows_teller

LOGIN = Login("0912345679", "old")
AT = datetime(2026, 12, 27, 1, 9, 20)


def book_with_account(path, store):
    """Return the id of a customer's account whose saved login is :data:`LOGIN`."""
    db = connect(path)
    try:
        book = CustomerBook(db, store)
        customer = book.add_customer("Anh Minh")
        return book.add_account(customer.id, LOGIN, "Căn A").id
    finally:
        db.close()


def refusals_of(tmp_path, tell=None):
    store = MemoryStore()
    path = tmp_path / "booker.db"
    account = book_with_account(path, store)
    return Refusals(path, store, tell, now=lambda: AT), account


def test_a_refused_login_is_kept_until_saved_again(tmp_path):
    refusals, account = refusals_of(tmp_path)
    assert refusals.refused_at(LOGIN) is None

    refusals.record(LOGIN)

    assert refusals.refused_at(LOGIN) == "2026-12-27T01:09:20"
    db = connect(refusals.path)
    try:
        book = CustomerBook(db, refusals.store)
        assert book.refusals() == {account: "2026-12-27T01:09:20"}
        book.change_account(account, "Căn A", password="new")
    finally:
        db.close()
    assert refusals.refused_at(Login(LOGIN.phone, "new")) is None


def test_a_new_label_alone_keeps_the_refusal(tmp_path):
    refusals, account = refusals_of(tmp_path)
    refusals.record(LOGIN)
    db = connect(refusals.path)
    try:
        CustomerBook(db, refusals.store).change_account(account, "Căn B")
    finally:
        db.close()
    assert refusals.refused_at(LOGIN) is not None


def test_the_user_is_told_once(tmp_path):
    told = []
    refusals, account = refusals_of(tmp_path, told.append)

    refusals.record(LOGIN)
    refusals.record(LOGIN)

    assert told == [Holder(account, "Anh Minh", "Căn A")]


def test_a_teller_that_fails_costs_nothing(tmp_path):
    def tell(holder):
        raise OSError("no toast")

    refusals, _ = refusals_of(tmp_path, tell)
    refusals.record(LOGIN)
    assert refusals.refused_at(LOGIN) is not None


def test_a_login_of_no_account_is_not_kept(tmp_path):
    refusals, _ = refusals_of(tmp_path)
    other = Login("0911111111", "x")

    refusals.record(other)

    assert refusals.refused_at(other) is None
    assert refusals.refused_at(LOGIN) is None


def test_removing_the_account_forgets_its_refusal(tmp_path):
    refusals, account = refusals_of(tmp_path)
    refusals.record(LOGIN)
    db = connect(refusals.path)
    try:
        book = CustomerBook(db, refusals.store)
        book.remove_account(account)
        assert book.refusals() == {}
    finally:
        db.close()


def test_removing_the_customer_forgets_their_refusals(tmp_path):
    refusals, account = refusals_of(tmp_path)
    refusals.record(LOGIN)
    db = connect(refusals.path)
    try:
        book = CustomerBook(db, refusals.store)
        book.remove_customer(book.owner(account).id)
        assert book.refusals() == {}
    finally:
        db.close()


def test_a_database_that_cannot_be_read_tells_of_no_refusal(tmp_path, monkeypatch):
    refusals, _ = refusals_of(tmp_path)
    refusals.record(LOGIN)

    def broken(path):
        raise sqlite3.OperationalError("disk I/O error")

    monkeypatch.setattr("court_booker.refusals.connect", broken)
    assert refusals.refused_at(LOGIN) is None
    refusals.record(LOGIN)  # only logs


def test_the_windows_notice_names_the_account_and_the_way_out(monkeypatch):
    shown = []
    monkeypatch.setattr("court_booker.refusals.send_windows", lambda *texts: shown.append(texts))

    tell = windows_teller(Config(mumu_index=1))
    assert tell is not None
    tell(Holder("a1", "Anh Minh", "Căn A"))

    assert shown == [format_login_refused(account="Anh Minh · Căn A", instance=1)]
    title, body = shown[0]
    assert title == "MuMu 1 · Mật khẩu đã lưu bị từ chối"
    assert body.startswith("Anh Minh · Căn A: app Vinhomes báo sai mật khẩu.")
    assert "trang Khách" in body


def test_no_teller_when_windows_notifications_are_off():
    assert windows_teller(Config(windows_notification=False)) is None


def test_the_notice_in_english():
    title, body = format_login_refused(account="A · B", language="en")
    assert title == "Saved password refused"
    assert "until it is saved again on Customers" in body
