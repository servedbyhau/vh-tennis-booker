"""Cancelling a ticket on a scripted app; no device required."""

import json
import logging
import sqlite3
from dataclasses import replace
from datetime import datetime
from xml.sax.saxutils import quoteattr

import pytest

from court_booker import cancel, cli, machine_task
from court_booker.cancel import cancel_ticket
from court_booker.config import Config
from court_booker.errors import (
    LockHeldError,
    NavigationError,
    TicketNotCancelledError,
    TicketTooLateError,
)
from court_booker.flow import Booker
from court_booker.history import Holder
from court_booker.machine_task import machine_config
from court_booker.tickets import CANCELLED, Ticket

WIDTH, HEIGHT = 540, 1600
ICON = (472, 42, 528, 100)
CANCEL = "Hủy tiện ích"
QUESTION = "Bạn chắc chắn muốn hủy tiện ích?"
PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00"
    b"\x00\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18"
    b"\xd8N\x00\x00\x00\x00IEND\xaeB`\x82"
)
"""A screenshot: one pixel."""
LIST = [
    ("", (6, 38, 72, 104), True),
    ("Danh sách tiện ích", (141, 52, 399, 89), False),
    ("", ICON, True),
    ("Sân Tennis", (388, 240, 505, 425), True),
    ("Sân cầu lông", (388, 425, 505, 609), True),
]


def card(code, status):
    """Return a card's label as the history page read on 2026-11-24."""
    return (
        f"Sân cầu lông\nMã đặt: {code}\nVị trí: S6 - Sân cầu lông\n"
        f"Thời gian: 26/11/2026 10:00 - 11:00\nTrạng thái:\n{status}\n"
        "Thời gian tạo: 24/11/2026 - 13:53"
    )


class CancelApp:
    """The app from its utilities list: the history page, a ticket, the question, the cancel.

    ``codes`` are the cards of the history page, newest first, four to a screen; a swipe shows
    the next four. After "Xác nhận" the page shows again with the card's old status until it
    is opened again, as the app does; ``refuse`` keeps the ticket booked, without ``ask`` the
    cancel button opens no question, and ``late`` shows the ticket without it, as the app does a
    few hours before its slot. ``slow`` is how many times the page opened again after the
    confirm still reads the old status, as it did twice in 45 cancels.
    """

    def __init__(self, *codes, cancelled=(), refuse=False, ask=True, late=False, slow=0):
        self.codes = list(codes)
        self.status = {code: "Đã huỷ" if code in cancelled else "Đã đăng ký" for code in codes}
        self.shown = dict(self.status)
        self.before = dict(self.status)
        self.slow = slow
        self.refuse = refuse
        self.ask = ask
        self.late = late
        self.screen = "list"
        self.ticket = None
        self.top = 0
        self.taps = []

    def nodes(self):
        if self.screen == "list":
            return LIST
        if self.screen == "history":
            page = [
                ("", (6, 38, 72, 104), True),
                ("Lịch sử tiện ích", (164, 52, 376, 89), False),
                ("", (472, 43, 528, 99), True),
            ]
            for row, code in enumerate(self.codes[self.top : self.top + 4]):
                top = 132 + row * 381
                page.append((card(code, self.shown[code]), (23, top, 517, top + 359), True))
            return page
        if self.screen == "dialog":
            return [
                (CANCEL, (0, 33, 540, 1600), False),
                (QUESTION, (46, 773, 494, 803), False),
                ("Hủy bỏ", (69, 827, 264, 921), True),
                ("Xác nhận", (276, 827, 471, 921), True),
            ]
        details = f"Sân cầu lông\nMã đặt lịch\n{self.ticket}\nMã giao dịch\n7654321"
        page = [
            ("", (6, 38, 72, 104), True),
            ("Chi tiết đặt lịch", (99, 52, 311, 89), False),
            (CANCEL, (376, 38, 528, 104), True),
            ("qr code", (133, 165, 408, 440), False),
            (details, (0, 642, 540, 1463), False),
            ("Đặt lịch khác", (35, 1490, 505, 1584), True),
        ]
        return [node for node in page if not (self.late and node[0] == CANCEL)]

    def dump_hierarchy(self, compressed=False):
        children = "".join(
            f"<node content-desc={quoteattr(desc, {chr(10): '&#10;'})} "
            f'bounds="[{box[0]},{box[1]}][{box[2]},{box[3]}]" '
            f'clickable="{"true" if clickable else "false"}" />'
            for desc, box, clickable in self.nodes()
        )
        root = f'<node content-desc="" bounds="[0,0][{WIDTH},{HEIGHT}]" clickable="true">'
        return f"<hierarchy>{root}{children}</node></hierarchy>"

    def click(self, x, y, label=""):
        hits = [
            (desc, box)
            for desc, box, clickable in self.nodes()
            if clickable and (desc == label if label else box[0] <= x <= box[2])
            if label or box[1] <= y <= box[3]
        ]
        assert hits, f"nothing to tap at ({x}, {y}) {label!r} on {self.screen}"
        desc, box = hits[0]
        if self.screen == "list" and box == ICON:
            self.taps.append("history")
            stale = "Xác nhận" in self.taps and self.slow > 0
            self.slow -= stale
            self.screen, self.top = "history", 0
            self.shown = dict(self.before if stale else self.status)
        elif self.screen == "history" and desc:
            self.ticket = desc.split("\n")[1].removeprefix("Mã đặt: ")
            self.taps.append(self.ticket)
            self.screen = "ticket"
        elif self.screen == "ticket" and desc == CANCEL:
            self.taps.append(desc)
            self.screen = "dialog" if self.ask else "ticket"
        elif self.screen == "dialog":
            self.taps.append(desc)
            if desc == "Xác nhận":
                self.screen = "history"  # the old statuses still show
                self.before = dict(self.status)
                if not self.refuse:
                    self.status[self.ticket] = "Đã huỷ"
            else:
                self.screen = "ticket"
        else:
            self.taps.append(desc or box)

    def screenshot(self, filename):
        with open(filename, "wb") as file:
            file.write(PNG)

    def press(self, key):
        self.screen = {"history": "list", "list": "list", "dialog": "ticket"}.get(
            self.screen, "history"
        )

    def swipe(self, x1, y1, x2, y2, duration=0.1):
        self.top += 4


class Clock:
    """Time that passes only in sleeps, and a little with every look at it."""

    def __init__(self):
        self.now = 0.0

    def __call__(self):
        self.now += 0.01
        return self.now

    def sleep(self, seconds):
        self.now += seconds


def run(app, code, seconds=60.0, folder=None):
    """Cancel ``code`` on ``app``; return the cards read after (and the picture's name)."""
    clock = Clock()
    booker = Booker(app, Config(sport="badminton", timeout=0.2))
    listed, picture = cancel_ticket(booker, code, seconds, clock, clock.sleep, folder)
    return listed if folder is None else (listed, picture)


def test_a_ticket_is_cancelled_through_its_page_and_the_question():
    app = CancelApp("2546028", "1111111")

    listed = run(app, "2546028")

    assert app.taps == ["history", "2546028", CANCEL, "Xác nhận", "history"]
    (ticket,) = [shown for shown in listed if shown.code == "2546028"]
    assert ticket.status == CANCELLED
    assert {shown.code for shown in listed} == {"2546028", "1111111"}


def test_a_ticket_cancelled_is_pictured_again_as_it_now_reads(tmp_path):
    app = CancelApp("2546028", "1111111")

    listed, picture = run(app, "2546028", folder=tmp_path)

    # Once the page opened again shows it cancelled, the ticket is opened and pictured.
    assert app.taps == ["history", "2546028", CANCEL, "Xác nhận", "history", "2546028"]
    assert picture == "2546028.png"
    assert (tmp_path / picture).read_bytes() == PNG
    assert next(t for t in listed if t.code == "2546028").status == CANCELLED


def test_a_picture_that_fails_leaves_the_cancel_done(tmp_path):
    app = CancelApp("2546028")
    app.screenshot = lambda filename: (_ for _ in ()).throw(OSError("disk full"))

    listed, picture = run(app, "2546028", folder=tmp_path)

    assert picture is None
    assert listed[0].status == CANCELLED


def test_one_cancelled_already_is_left_as_it_is(caplog):
    caplog.set_level(logging.INFO, logger="court_booker")
    app = CancelApp("2546028", cancelled=["2546028"])

    listed = run(app, "2546028")

    assert app.taps == ["history"]
    assert listed[0].status == CANCELLED
    assert "Ticket 2546028 is cancelled already" in caplog.text


def test_a_ticket_further_down_is_found_by_swiping():
    codes = [str(1000000 + n) for n in range(6)]
    app = CancelApp(*codes)

    listed = run(app, codes[5])

    assert app.taps[1] == codes[5]
    assert next(t for t in listed if t.code == codes[5]).status == CANCELLED


def test_a_ticket_not_among_the_newest_is_never_tapped():
    codes = [str(1000000 + n) for n in range(30)]
    app = CancelApp(*codes)

    with pytest.raises(NavigationError, match="not among the newest"):
        run(app, codes[-1])
    assert app.taps == ["history"]


def test_without_the_question_nothing_is_confirmed(monkeypatch):
    monkeypatch.setattr(cancel, "_DIALOG_WAIT", 0.3)
    app = CancelApp("2546028", ask=False)

    with pytest.raises(NavigationError, match="question"):
        run(app, "2546028")
    assert "Xác nhận" not in app.taps
    assert app.status["2546028"] == "Đã đăng ký"


def test_a_ticket_too_close_to_its_slot_is_told_too_late_and_never_tapped(monkeypatch):
    monkeypatch.setattr(cancel, "_BUTTON_WAIT", 0.05)
    app = CancelApp("2546028", late=True)

    with pytest.raises(TicketTooLateError) as raised:
        run(app, "2546028")
    assert str(raised.value) == cancel.TOO_LATE  # the words the UI knows it by
    assert app.taps == ["history", "2546028"]
    assert app.status["2546028"] == "Đã đăng ký"


def test_a_ticket_the_app_keeps_is_not_cancelled():
    app = CancelApp("2546028", refuse=True)
    clock = Clock()
    booker = Booker(app, Config(sport="badminton", timeout=0.2))

    with pytest.raises(TicketNotCancelledError, match="still reads 'Đã đăng ký'"):
        cancel_ticket(booker, "2546028", 1000.0, clock, clock.sleep)
    # The page is opened again after the confirm, as the one it shows holds the old status,
    # until it has been given its time to show the cancel.
    assert app.taps.count("history") > 3
    assert cancel._SHOWN_WAIT - cancel._CHECK_PAUSE <= clock.now < cancel._SHOWN_WAIT + 10


def test_a_cancel_the_page_shows_late_is_waited_for():
    # On 2026-12-30 the page read "Đã đăng ký" three times in the 8 s after the confirm, and
    # the cancel was told failed although the app had cancelled the ticket.
    app = CancelApp("2546028", slow=5)

    listed = run(app, "2546028", seconds=200.0)

    assert app.taps.count("history") == 1 + 6
    assert next(t for t in listed if t.code == "2546028").status == CANCELLED


def test_the_wait_for_the_cancel_to_show_ends_at_the_deadline():
    app = CancelApp("2546028", refuse=True)
    clock = Clock()
    booker = Booker(app, Config(sport="badminton", timeout=0.2))

    with pytest.raises(TicketNotCancelledError):
        cancel_ticket(booker, "2546028", 20.0, clock, clock.sleep)
    assert clock.now < 20.0 + cancel._CHECK_PAUSE


def test_the_page_shown_after_the_confirm_is_not_trusted():
    app = CancelApp("2546028")

    run(app, "2546028")

    assert app.taps.count("history") == 2  # the page that showed it cancelled was opened anew


def test_a_machine_takes_its_own_settings_or_the_first_ones():
    config = Config(
        mumu_index=0,
        sport="tennis",
        instances=[{"mumu_index": 1, "sport": "pickleball", "court": "S9 - Sân Pickleball"}],
    )

    assert machine_config(config, None) is config
    assert machine_config(config, 0) is config
    assert machine_config(config, 1).sport == "pickleball"
    # A machine switched off in the Setup: its own index, the first machine's settings.
    off = machine_config(config, 2)
    assert (off.mumu_index, off.sport, off.instances) == (2, "tennis", [])
    assert replace(off, mumu_index=0, instances=config.instances) == config


class At(datetime):
    """The time of day the command runs at, 10:00 unless set."""

    moment = datetime(2026, 11, 24, 10, 0)

    @classmethod
    def now(cls, tz=None):
        return cls.moment


class FakeDevice:
    connected = True
    hung = False

    def __init__(self):
        self.closed = 0

    def close(self):
        self.closed += 1


class FakeSupervisor:
    def __init__(self, config, driver, report):
        self.config = config
        self.device = FakeDevice()
        made.append(self)

    def prepare(self, booker, deadline):
        self.prepared = deadline


made = []
PICTURE = "2546028.png"
TICKET = Ticket(
    "2546028", "Sân cầu lông", "S6 - Sân cầu lông", "2026-11-26", "10:00 - 11:00", "Đã huỷ", None
)


@pytest.fixture
def command(monkeypatch, tmp_path):
    """Run ``court-booker cancel`` with a fake device; return its exit code and quota reads."""
    made.clear()
    monkeypatch.setattr(machine_task, "datetime", At)
    monkeypatch.setattr(machine_task, "Supervisor", FakeSupervisor)
    monkeypatch.setattr(machine_task, "_mumu_off", lambda config: False)
    monkeypatch.setattr(
        cancel, "cancel_ticket", lambda booker, code, deadline, folder=None: ([TICKET], PICTURE)
    )
    reads = []
    monkeypatch.setattr(
        cancel, "read_quota", lambda booker, day, moment, report, **kw: reads.append((day, kw))
    )

    def run(*argv):
        return cli.main(["cancel", "--config", str(tmp_path / "missing.toml"), *argv])

    run.reads = reads
    return run


def events(data_home):
    with sqlite3.connect(data_home / "booker.db") as db:
        return [
            (kind, json.loads(data)) for kind, data in db.execute("SELECT kind, data FROM events")
        ]


def test_the_command_cancels_records_the_ticket_and_reads_its_quota(command, data_home):
    assert command("2546028") == cli.EXIT_OK

    (done,) = [data for kind, data in events(data_home) if kind == "ticket_cancelled"]
    assert done == {
        "code": "2546028",
        "utility": "Sân cầu lông",
        "court": "S6 - Sân cầu lông",
        "play_date": "2026-11-26",
        "slot": "10:00 - 11:00",
    }
    with sqlite3.connect(data_home / "booker.db") as db:
        rows = db.execute("SELECT code, device, status, photo FROM tickets").fetchall()
    # The picture taken once cancelled is the ticket's picture from now on.
    assert rows == [("2546028", 0, "cancelled", PICTURE)]
    ((day, kw),) = command.reads
    assert day.isoformat() == "2026-11-26"
    assert (kw["utility"], kw["sport"]) == ("Sân cầu lông", "badminton")
    assert made[0].device.closed == 1  # the driver is stopped once done


def test_no_cancel_from_half_an_hour_before_the_wake_time(command, data_home, monkeypatch):
    monkeypatch.setattr(At, "moment", datetime(2026, 11, 24, 5, 20))

    assert command("2546028") == cli.EXIT_BAD_REQUEST

    assert made == []  # MuMu is not touched
    ((kind, data),) = events(data_home)
    assert kind == "ticket_not_cancelled"
    assert data["code"] == "2546028"
    assert "No cancel from 05:15 to 06:05" in data["reason"]


def test_a_ticket_the_app_keeps_fails_the_command(command, data_home, monkeypatch):
    def refuse(booker, code, deadline, folder=None):
        raise TicketNotCancelledError("Ticket 2546028 still reads 'Đã đăng ký' after the cancel")

    monkeypatch.setattr(cancel, "cancel_ticket", refuse)

    assert command("2546028") == cli.EXIT_ROUND_FAILED

    (failed,) = [data for kind, data in events(data_home) if kind == "ticket_not_cancelled"]
    assert "still reads" in failed["reason"]
    assert command.reads == []


def test_a_machine_busy_with_a_run_cancels_nothing(command, data_home, monkeypatch):
    def busy(self, trigger):
        raise LockHeldError("Another run is in progress")

    monkeypatch.setattr(machine_task.RunLock, "acquire", busy)

    assert command("2546028") == cli.EXIT_BUSY
    assert made == []


def test_the_quota_read_after_a_cancel_counts_for_the_account(command, data_home, monkeypatch):
    holder = Holder("acc-1", "An", "Căn A")
    monkeypatch.setattr(machine_task, "holder_on", lambda path, store, device: holder)

    assert command("2546028", "--instance", "0") == cli.EXIT_OK

    ((_, kw),) = command.reads
    assert kw["account_id"] == "acc-1"


@pytest.fixture
def accounts(data_home, saved_logins):
    """The machine's own account on MuMu 0 and a customer's on no machine: (own, guest) ids."""
    from court_booker.credentials import Login
    from court_booker.customers import CustomerBook
    from court_booker.history import connect

    data_home.mkdir(parents=True, exist_ok=True)
    db = connect(data_home / "booker.db")
    book = CustomerBook(db, saved_logins)
    own = book.add_account(book.add_customer("An").id, Login("0900000011", "x"), "Căn A")
    book.attach(own.id, 0)
    guest = book.add_account(book.add_customer("Bình").id, Login("0900000022", "y"), "Căn B")
    db.close()
    return own.id, guest.id


def booked(data_home, holder, *codes):
    """Record ``codes`` as booked badminton tickets of ``holder``'s account, as a run does."""
    from court_booker.history import History, connect

    store = History(connect(data_home / "booker.db"))
    store.set_holder(holder)
    tickets = [replace(TICKET, code=code, status_text="Đã đăng ký") for code in codes]
    store.save_tickets(0, tickets, {}, datetime(2026, 11, 24, 6, 1))
    store.close()


@pytest.fixture
def several(command, accounts, data_home, monkeypatch):
    """Tickets 1 and 3 of the guest's account, 2 of the machine's own; the cancels and logins."""
    own, guest = accounts
    booked(data_home, Holder(guest, "Bình", "Căn B"), "1000001", "1000003")
    booked(data_home, Holder(own, "An", "Căn A"), "1000002")
    done = []

    def cancel_one(booker, code, deadline, folder=None):
        done.append(code)
        return [replace(TICKET, code=code)], None

    monkeypatch.setattr(cancel, "cancel_ticket", cancel_one)
    logins = []
    monkeypatch.setattr(
        machine_task.Booker, "switch_account", lambda booker, login_for: logins.append(login_for())
    )
    command.done, command.logins = done, logins
    return command


def test_several_tickets_are_cancelled_each_account_s_together(several):
    assert several("1000001", "1000002", "1000003") == cli.EXIT_OK

    # The machine's own account's first, then the guest's, logged in once for both.
    assert several.done == ["1000002", "1000001", "1000003"]
    assert [login.phone for login in several.logins] == ["0900000022", "0900000011"]
    # The quota read once an account's last ticket of the utility is cancelled.
    assert len(several.reads) == 2


def test_a_ticket_not_cancelled_is_told_and_the_next_one_cancelled(several, data_home, monkeypatch):
    def cancel_one(booker, code, deadline, folder=None):
        several.done.append(code)
        if code == "1000003":
            raise TicketNotCancelledError(f"Ticket {code} still reads 'Đã đăng ký'")
        return [replace(TICKET, code=code)], None

    monkeypatch.setattr(cancel, "cancel_ticket", cancel_one)

    assert several("1000003", "1000001", "1000002") == cli.EXIT_ROUND_FAILED

    assert several.done == ["1000002", "1000003", "1000001"]
    told = [(kind, data["code"]) for kind, data in events(data_home) if "cancelled" in kind]
    assert told == [
        ("ticket_cancelled", "1000002"),
        ("ticket_not_cancelled", "1000003"),
        ("ticket_cancelled", "1000001"),
    ]
    assert len(several.reads) == 2


def test_a_ticket_too_late_to_cancel_is_told_so(several, data_home, monkeypatch):
    def cancel_one(booker, code, deadline, folder=None):
        if code == "1000003":
            raise TicketTooLateError(cancel.TOO_LATE)
        return [replace(TICKET, code=code)], None

    monkeypatch.setattr(cancel, "cancel_ticket", cancel_one)

    assert several("1000001", "1000003") == cli.EXIT_ROUND_FAILED

    told = [data for kind, data in events(data_home) if kind == "ticket_not_cancelled"]
    assert [(data["code"], data["reason"]) for data in told] == [("1000003", cancel.TOO_LATE)]


def test_the_quota_given_back_is_read_even_when_the_last_ticket_fails(several, monkeypatch):
    def cancel_one(booker, code, deadline, folder=None):
        if code == "1000003":
            raise TicketNotCancelledError(f"Ticket {code} still reads 'Đã đăng ký'")
        return [replace(TICKET, code=code)], None

    monkeypatch.setattr(cancel, "cancel_ticket", cancel_one)

    assert several("1000001", "1000003") == cli.EXIT_ROUND_FAILED

    assert len(several.reads) == 1  # ticket 1000001 gave its slot back


def test_too_many_tickets_are_not_cancelled_in_one_go(command):
    with pytest.raises(SystemExit):
        command(*(str(1000000 + n) for n in range(cancel.MAX_CANCELS + 1)))

    assert made == []
