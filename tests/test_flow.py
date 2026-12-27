"""Flow tests against a scripted fake app; no emulator required."""

import logging
import threading
from datetime import date
from xml.sax.saxutils import quoteattr

import pytest

import court_booker.flow as flow
from court_booker.config import Config
from court_booker.credentials import Login
from court_booker.errors import (
    AppNotReadyError,
    BookingNotOpenError,
    BookingRejectedError,
    BookingUnconfirmedError,
    DeviceNotRespondingError,
    ElementNotFoundError,
    LoggedOutError,
    LoginFailedError,
    LoginRefusedError,
    LoginStalledError,
    NavigationError,
    QuotaFullError,
    SlotUnavailableError,
    WrongAccountError,
)
from court_booker.events import EventKind, MemorySink, Reporter
from court_booker.flow import Booked, Booker
from court_booker.notify import failure_reason
from court_booker.screen import Node, Screen
from court_booker.watchdog import GuardedDevice, Watchdog

WIDTH, HEIGHT = 540, 1600
TARGET = date(2026, 10, 11)
DAY_10 = "10, Thứ Bảy, 10 tháng 10, 2026"
DAY_11 = "11, Chủ Nhật, 11 tháng 10, 2026"
CHECKBOX = (35, 1323, 79, 1367)


def node(desc, box, clickable=True):
    return desc, box, clickable


CONTINUE = node("Tiếp tục", (35, 1490, 505, 1584))
DAYS = [node(DAY_10, (381, 344, 455, 402)), node(DAY_11, (455, 344, 529, 402))]
SLOTS = [
    node("11:00 - 12:00", (277, 884, 502, 968)),
    node("14:00 - 15:00\nHết chỗ", (38, 982, 263, 1066)),
]
COURTS = [
    node("S10 - Sân tennis", (35, 1024, 505, 1144)),
    node("S9 - Sân tennis\nHết chỗ", (35, 1157, 505, 1277)),
]
COURT_LIST = node("Chọn vị trí/dịch vụ", (35, 958, 237, 992), False)
VENUE_LIST = node("Chọn phân khu", (35, 958, 201, 992), False)
VENUE = node("Origami Grand Park", (35, 1024, 505, 1134))
RESIDENTS = node("Phí đặt chỗ 0 VND\nSố lượng cư dân\n4", (35, 873, 505, 1125), False)
QUOTA_MESSAGE = "Căn hộ đã hết hạn mức đăng ký tiện ích cho phép."
NOTICE = [  # read from the device on 2026-10-10; the dialog hides the page beneath
    node("", (0, 0, 540, 1600)),
    node("Thông báo", (0, 33, 540, 1600), False),
    node(QUOTA_MESSAGE, (47, 758, 493, 817), False),
    node("Đóng", (47, 841, 493, 936)),
    node("7:43 PM", (6, 5, 50, 28), False),
    node("Wifi signal full.", (439, 5, 460, 26), False),
]
TAKEN_MESSAGE = "Tiện ích đã hết chỗ, vui lòng chọn vị trí/thời gian khác"  # 2026-10-15
TAKEN_NOTICE = [  # someone else booked the slot first
    (TAKEN_MESSAGE if desc == QUOTA_MESSAGE else desc, box, clickable)
    for desc, box, clickable in NOTICE
]
CONFIRM_PAGE = [
    node("Xác nhận đăng ký", (145, 52, 395, 89), False),
    node("", (0, 1292, 540, 1465)),
    node("", CHECKBOX),
    node("Tôi đã hiểu và đồng ý với ", (79, 1322, 313, 1355), False),
]
TICKET = [node("Chi tiết đặt lịch", (99, 52, 311, 89), False)]  # first read, 2026-10-14
PROCESSING = node("Đang xử lý", (407, 154, 499, 177), False)  # status at 06:00 on 2026-10-15
LOADING = [  # read while the next screen is built, 2026-10-15: only the status bar is labelled
    node("", (0, 0, 540, 1600)),
    node("4:44 PM", (6, 5, 50, 28), False),
    node("Wifi signal full.", (439, 5, 460, 26), False),
]


def details(when="11/10/2026 11:00 - 12:00", court="S10 - Sân tennis"):
    """Return the booking details of the confirmation page: one label, as read on 2026-10-15."""
    return node(
        f"Sân Tennis\nThời gian đặt lịch\n{when}\nVị trí/dịch vụ\n{court}\n"
        "Thông tin thanh toán\nNhà cung cấp\nVinhomes\nTổng tiền\n0 VND",
        (0, 210, 540, 775),
        False,
    )


DETAILS = details()
ENGLISH = {  # the same labels with the app set to English, read on 2026-10-20
    "Tiện ích": "Utilities",
    "Sân Tennis": "Tennis",
    DAY_10: "10, Saturday, October 10, 2026",
    DAY_11: "11, Sunday, October 11, 2026",
    "Tiếp tục": "Next",
    "14:00 - 15:00\nHết chỗ": "14:00 - 15:00\nFull",
    "S9 - Sân tennis\nHết chỗ": "S9 - Sân tennis\nFull",
    "Chọn phân khu": "Select subdivision",
    "Chọn vị trí/dịch vụ": "Select place/service",
    RESIDENTS[0]: "Booking fee 0 VND\nNumber of residents\n4",
    "Xác nhận đăng ký": "Confirm registration",
    "Tôi đã hiểu và đồng ý với ": "I have read, understood, and agree to ",
    DETAILS[0]: (
        "Tennis\nSchedule time\n11/10/2026 11:00 - 12:00\nPlace/service\nS10 - Sân tennis\n"
        "Payment information\nSupplier\nVinhomes\nTotal amount\n0 VND"
    ),
    "Xác nhận": "Confirm",
    "Chi tiết đặt lịch": "Booking details",
    "Đang xử lý": "Processing",
    "Thông báo": "Notification",
    QUOTA_MESSAGE: "The apartment has reached the allowed utility registration quota.",
    "Đóng": "Close",
}


def english(taps):
    """Return ``taps`` with each label as the app in English shows it."""
    return [ENGLISH.get(tap, tap) for tap in taps]


def in_english(app):
    """Set ``app`` to English: its screens and taps use the English labels."""
    app.screens = {
        name: [(ENGLISH.get(found[0], found[0]), *found[1:]) for found in nodes]
        for name, nodes in app.screens.items()
    }
    app.taps_to = {
        (screen, ENGLISH.get(key, key)): target for (screen, key), target in app.taps_to.items()
    }
    return app


class FakeApp:
    """Scripted app: each screen is a list of nodes; taps and Back switch screens.

    A switch takes effect at once, like a tap the app handles before the next
    one, or after ``delay`` dumps, like a screen that is still loading. A list of
    switches is followed in turn, each ``delay`` counted from the one before.
    """

    def __init__(self, screens, taps_to, backs_to, screen, launches_to=None, current=""):
        self.screens = screens
        self.taps_to = taps_to
        self.backs_to = backs_to
        self.screen = screen
        self.launches_to = launches_to
        self.current = current
        self.pending = []
        self.swallow = {}
        self.on_swipe = None
        self.ops = []
        self.taps = []
        self.labels = []
        """The label sent with each tap, as the driver needs it."""
        self.calls = []
        self.swipes = 0
        self.swipe_args = []
        self.shells = []
        self.typed = []
        """``(screen, field box, text)`` of each text typed in."""
        self.types_to = {}
        """``(screen, field box)`` to the screen typing there leads to, as ``taps_to``."""

    def go(self, target):
        steps = target if isinstance(target, list) else [target]
        self.pending = [[step, 0] if isinstance(step, str) else list(step) for step in steps]
        self.switch()

    def switch(self):
        while self.pending and self.pending[0][1] <= 0:
            self.screen = self.pending.pop(0)[0]

    def dump_hierarchy(self, compressed=False):
        self.ops.append("dump")
        if self.pending:
            self.pending[0][1] -= 1
            self.switch()
        children = "".join(
            f"<node content-desc={quoteattr(desc, {chr(10): '&#10;'})} "
            f'bounds="[{box[0]},{box[1]}][{box[2]},{box[3]}]" '
            f'clickable="{"true" if clickable else "false"}"'
            + "".join(f' {name}="{str(value).lower()}"' for name, value in extra.items())
            + " />"
            for desc, box, clickable, *rest in self.screens[self.screen]
            for extra in [rest[0] if rest else {}]
        )
        root = f'<node content-desc="" bounds="[0,0][{WIDTH},{HEIGHT}]" clickable="false">'
        return f"<hierarchy>{root}{children}</node></hierarchy>"

    def click(self, x, y, label=""):
        self.labels.append(label)
        hits = [
            (desc, box)
            for desc, box, *_ in self.screens[self.screen]
            if box[0] <= x <= box[2] and box[1] <= y <= box[3]
        ]
        if not hits:
            self.ops.append(("click", None))
            return
        desc, box = min(hits, key=lambda hit: (hit[1][2] - hit[1][0]) * (hit[1][3] - hit[1][1]))
        key = desc or box
        self.ops.append(("click", key))
        self.taps.append(key)
        if self.swallow.get(key, 0) > 0:
            self.swallow[key] -= 1
            return
        target = self.taps_to.get((self.screen, key))
        if target is not None:
            self.go(target)

    def set_text(self, x, y, text):
        fields = [
            box
            for _, box, _, *rest in self.screens[self.screen]
            if rest and rest[0].get("editable") and box[0] <= x <= box[2] and box[1] <= y <= box[3]
        ]
        assert fields, f"no field at ({x}, {y}) on {self.screen}"
        self.typed.append((self.screen, fields[0], text))
        target = self.types_to.get((self.screen, fields[0]))
        if target is not None:
            self.go(target)

    def press(self, key):
        self.calls.append(key)
        target = self.backs_to.get(self.screen)
        if target is not None:
            self.go(target)

    def window_size(self):
        # MuMu's tablet resolution reports the landscape size while the app is portrait.
        return HEIGHT, WIDTH

    def swipe(self, *args):
        self.swipes += 1
        self.swipe_args.append(args)
        if self.on_swipe is not None:
            self.on_swipe(self)

    def app_stop(self, package):
        self.calls.append("app_stop")

    def app_start(self, package):
        self.calls.append("app_start")
        if self.launches_to is not None:
            self.go(self.launches_to)

    def app_current(self):
        return {"package": self.current}

    def shell(self, command):
        self.shells.append(command)


HOME_TAB = "Trang chủ\nTab 1 trong tổng số 2"
ACCOUNT_TAB = "Tài khoản\nTab 2 trong tổng số 2"
TABS = [node(HOME_TAB, (0, 1524, 270, 1599)), node(ACCOUNT_TAB, (270, 1524, 540, 1599))]


def account_page(phone):
    """Return the account tab as read on 2026-11-22, with a made-up resident."""
    return [
        node("Tài khoản", (0, 0, 540, 1523)),
        node(f"Nguyễn Văn A\n{phone}", (0, 260, 540, 404)),
        node("S1.0101.01\nVinhomes Grand Park", (0, 660, 540, 774)),
        node("Thay đổi", (383, 684, 494, 750)),
        node("Đổi mật khẩu", (0, 797, 540, 879)),
        node("Xóa tài khoản", (0, 1288, 540, 1370)),
        node("Đăng xuất", (35, 1418, 505, 1512)),
        *TABS,
    ]


ACCOUNT_PAGE = account_page("0900000079")
LOG_OUT_DIALOG = [
    node("", (0, 0, 540, 1600)),
    node("Đăng xuất", (0, 33, 540, 1600), False),
    node("Bạn có muốn đăng xuất khỏi ứng dụng?", (46, 773, 494, 803), False),
    node("Hủy bỏ", (69, 827, 264, 921)),
    node("Đồng ý", (276, 827, 471, 921)),
]


def booking_app(
    screen="utilities",
    courts=COURTS,
    via_venue=False,
    slot_delay=0,
    shown=(DETAILS,),
    ticket=TICKET,
    english=False,
):
    screens = {
        "loading": LOADING,
        "home": [node("Tiện ích", (200, 1400, 340, 1480)), *TABS],
        "account": ACCOUNT_PAGE,
        "utilities": [node("Sân Tennis", (35, 300, 505, 360))],
        "calendar": [*DAYS, CONTINUE],
        "calendar_slots": DAYS + SLOTS + [CONTINUE],
        "calendar_selected": DAYS + SLOTS + [CONTINUE],
        "venue": [VENUE_LIST, VENUE],
        "courts": [COURT_LIST, *courts],
        "details": [node("S10 - Sân tennis", (116, 975, 274, 1004), False), RESIDENTS, CONTINUE],
        "confirm": [*CONFIRM_PAGE, *shown, node("Xác nhận", (35, 1490, 505, 1584), False)],
        "confirm_ticked": [*CONFIRM_PAGE, *shown, node("Xác nhận", (35, 1490, 505, 1584))],
        "ticket": ticket,
    }
    taps_to = {
        ("home", "Tiện ích"): "utilities",
        ("home", ACCOUNT_TAB): "account",
        ("account", HOME_TAB): "home",
        ("utilities", "Sân Tennis"): "calendar",
        ("calendar", DAY_11): ("calendar_slots", slot_delay),
        ("calendar_slots", "11:00 - 12:00"): "calendar_selected",
        ("calendar_selected", "Tiếp tục"): "venue" if via_venue else "courts",
        ("venue", "Origami Grand Park"): "courts",
        ("courts", "S10 - Sân tennis"): "details",
        ("details", "Tiếp tục"): "confirm",
        ("confirm", CHECKBOX): "confirm_ticked",
        ("confirm_ticked", "Xác nhận"): "ticket",
    }
    backs_to = {
        "utilities": "home",
        "ticket": "utilities",
        "confirm": "details",
        "confirm_ticked": "details",
        "details": "courts",
        "courts": "venue" if via_venue else "calendar_selected",
        "venue": "calendar_selected",
        "calendar": "utilities",
        "calendar_slots": "utilities",
        "calendar_selected": "utilities",
    }
    app = FakeApp(screens, taps_to, backs_to, screen, launches_to="home")
    return in_english(app) if english else app


def prepared(app, config=None):
    """Return a booker that ran ``prepare`` on ``app``, then put ``app`` back on its screen.

    ``prepare`` finds the app's language on the home screen; the records of ``app`` and the
    command count start afresh.
    """
    screen = app.screen
    booker = Booker(app, config or Config())
    booker.prepare()
    app.screen = screen
    for record in (app.ops, app.taps, app.labels, app.calls, app.shells):
        record.clear()
    booker.commands = 0
    return booker


@pytest.fixture(autouse=True)
def fake_time(monkeypatch):
    """Make sleeps advance a fake monotonic clock, so timeouts pass instantly."""
    now = [0.0]
    monkeypatch.setattr(flow.time, "monotonic", lambda: now[0])
    monkeypatch.setattr(flow.time, "sleep", lambda seconds: now.__setitem__(0, now[0] + seconds))
    return now


FULL_ROUND = [
    "Sân Tennis",
    DAY_11,
    "11:00 - 12:00",
    "Tiếp tục",
    "S10 - Sân tennis",
    "Tiếp tục",
    CHECKBOX,
    "Xác nhận",
]


def test_book_reads_each_screen_once_and_taps_by_coordinates():
    app = booking_app()
    booker = Booker(app, Config())

    booker.book("11:00 - 12:00", TARGET)

    assert app.taps == FULL_ROUND
    assert app.screen == "ticket"
    # 8 taps plus one read per screen: start, calendar, slots, courts, details,
    # confirmation, enabled confirm button, ticket.
    assert booker.commands == 16


def test_every_tap_names_its_element_for_the_driver():
    app = booking_app()

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    # The driver clicks by label; the consent checkbox has none and goes by position.
    assert app.labels == [tap if isinstance(tap, str) else "" for tap in FULL_ROUND]


def test_continue_waits_for_the_app_to_take_the_slot(fake_time):
    app = booking_app()
    tapped = {}
    click = app.click

    def timed_click(x, y, label=""):
        tapped.setdefault(label, fake_time[0])
        click(x, y, label)

    app.click = timed_click
    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    # Sooner, the app books the slot selected before (field notes).
    assert tapped["Tiếp tục"] - tapped["11:00 - 12:00"] >= flow._SLOT_SETTLE


def test_confirm_waits_for_the_app_to_take_the_tick(fake_time):
    app = booking_app()
    tapped = {}
    click = app.click

    def timed_click(x, y, label=""):
        tapped[label] = fake_time[0]
        click(x, y, label)

    app.click = timed_click
    booker = Booker(app, Config())
    booker.book("11:00 - 12:00", TARGET)

    # Sooner, the app ignores "Xác nhận" (field notes); the checkbox has no label.
    assert tapped["Xác nhận"] - tapped[""] >= flow._TERMS_SETTLE
    assert booker.commands == 16


def test_book_reports_each_step_without_extra_commands():
    app = booking_app()
    sink = MemorySink()
    booker = Booker(app, Config(), Reporter(sink))

    booker.book("11:00 - 12:00", TARGET)

    assert sink.kinds == [
        EventKind.CALENDAR_OPENED,
        EventKind.DATE_SELECTED,
        EventKind.SLOT_SELECTED,
        EventKind.COURT_SELECTED,
        EventKind.TERMS_ACCEPTED,
    ]
    assert [event.data for event in sink.events] == [
        {"attempt": 1},
        {"date": "2026-10-11"},
        {"slot": "11:00 - 12:00", "swipes": 0},
        {"court": "S10 - Sân tennis"},
        {},
    ]
    assert booker.commands == 16


def test_every_new_screen_is_logged_once(caplog):
    caplog.set_level(logging.DEBUG, logger="court_booker")
    app = booking_app(slot_delay=5)  # the calendar is read six times before slots show
    booker = Booker(app, Config())

    booker.book("11:00 - 12:00", TARGET)

    screens = [r.getMessage() for r in caplog.records if r.getMessage().startswith("Screen (")]
    # utilities, calendar, slots, courts, details, confirmation before and after the tick,
    # ticket; the slot list after the slot tap reads the same and is not logged again.
    assert len(screens) == len(set(screens)) == 8
    assert screens[0].startswith("Screen (1 elements):\n  [35,300][505,360] clickable 'Sân")
    assert screens[-1] == "Screen (1 elements):\n  [99,52][311,89] 'Chi tiết đặt lịch'"
    assert booker.commands == app.ops.count("dump") + len(app.taps)


def test_taps_and_back_presses_are_logged(caplog):
    caplog.set_level(logging.DEBUG, logger="court_booker")
    app = booking_app()
    booker = Booker(app, Config())

    booker.book("11:00 - 12:00", TARGET)
    booker.return_to_utilities()

    messages = [record.getMessage() for record in caplog.records]
    assert "Tap 'Sân Tennis' at (270, 330)" in messages
    assert "Tap (57, 1345)" in messages  # the unlabelled consent checkbox
    assert messages[-2:] == [
        "Press Back",
        "Screen (1 elements):\n  [35,300][505,360] clickable 'Sân Tennis'",
    ]


def test_book_waits_for_slow_slot_list():
    app = booking_app(slot_delay=5)

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps == FULL_ROUND


def test_dry_run_stops_before_final_confirmation():
    app = booking_app()

    booked = Booker(app, Config()).book("11:00 - 12:00", TARGET, dry_run=True)

    assert app.taps == FULL_ROUND[:-1]
    assert app.screen == "confirm_ticked"
    assert booked.event_data() == {
        "shown_date": "2026-10-11",
        "shown_slot": "11:00 - 12:00",
        "shown_court": "S10 - Sân tennis",
    }


def test_book_returns_what_the_confirmation_page_and_ticket_showed(caplog):
    caplog.set_level(logging.INFO, logger="court_booker")
    app = booking_app(ticket=[*TICKET, PROCESSING])
    booker = Booker(app, Config())

    booked = booker.book("11:00 - 12:00", TARGET)

    assert booked == Booked("2026-10-11", "11:00 - 12:00", "S10 - Sân tennis", "Đang xử lý")
    assert "Confirmation page: 2026-10-11 11:00 - 12:00 on S10 - Sân tennis" in caplog.text
    assert booker.commands == 16


def test_other_court_on_the_confirmation_page_is_booked_with_a_warning(caplog):
    app = booking_app(shown=[details(court="S9 - Sân tennis")])

    booked = Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps == FULL_ROUND
    assert booked.shown_court == "S9 - Sân tennis"
    [warning] = [r for r in caplog.records if r.levelno == logging.WARNING]
    assert warning.getMessage() == (
        "The confirmation page books 2026-10-11 11:00 - 12:00 on S9 - Sân tennis, "
        "not 2026-10-11 11:00 - 12:00 on S10 - Sân tennis; confirming anyway"
    )


def test_confirmation_page_without_details_only_warns(caplog):
    app = booking_app(shown=[])

    booked = Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.screen == "ticket"
    assert booked == Booked()
    assert "Could not read the date, slot and court on the confirmation page" in caplog.text


def test_frames_without_the_ticket_are_read_again_until_it_shows():
    app = booking_app()
    # 2026-10-15: the page stays while the server answers, then a frame without labels.
    app.taps_to[("confirm_ticked", "Xác nhận")] = [("loading", 2), ("ticket", 2)]
    booker = Booker(app, Config())

    booked = booker.book("11:00 - 12:00", TARGET)

    assert app.screen == "ticket"
    assert booked.ticket_status is None
    assert booker.commands == 16 + 3  # the page and the empty frame were read too


def test_notice_after_a_frame_without_labels_fails_the_round():
    app = refusing_app()
    app.taps_to[("confirm_ticked", "Xác nhận")] = ["loading", ("notice", 2)]

    with pytest.raises(BookingRejectedError, match=f"refused the booking: {TAKEN_MESSAGE}"):
        Booker(app, Config()).book("11:00 - 12:00", TARGET)


def test_neither_ticket_nor_notice_in_time_fails_the_round_as_unknown(fake_time):
    app = booking_app()
    app.taps_to[("confirm_ticked", "Xác nhận")] = "loading"

    with pytest.raises(
        BookingUnconfirmedError,
        match=r"Outcome unknown: .* 30 s after confirming \(taps on 'Xác nhận': 1\)",
    ):
        Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps == FULL_ROUND  # never tapped again while the next screen is built
    assert fake_time[0] >= 30


def timed_taps(app, now):
    """Record the fake time of every tap on ``app``, by label."""
    times = {}
    click = app.click

    def timed_click(x, y, label=""):
        times.setdefault(label, []).append(now[0])
        click(x, y, label)

    app.click = timed_click
    return times


def test_a_confirm_the_app_swallowed_is_tapped_again_after_three_seconds(fake_time, caplog):
    caplog.set_level(logging.INFO, logger="court_booker")
    app = booking_app()
    app.swallow = {"Xác nhận": 1}  # 2 of 26 rounds under simulated load, 2026-10-19
    times = timed_taps(app, fake_time)

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps == [*FULL_ROUND, "Xác nhận"]
    assert app.screen == "ticket"
    first, second = times["Xác nhận"]
    assert 3.0 <= second - first < 3.1
    assert (
        "'Xác nhận' tapped again 3.0 s after the last tap with the page unchanged (attempt 2)"
        in caplog.text
    )


def test_a_confirm_swallowed_again_and_again_is_repeated_every_three_seconds(fake_time):
    app = booking_app()
    app.taps_to[("confirm_ticked", "Xác nhận")] = "confirm_ticked"
    times = timed_taps(app, fake_time)

    with pytest.raises(BookingUnconfirmedError, match=r"\(taps on 'Xác nhận': 10\)"):
        Booker(app, Config()).book("11:00 - 12:00", TARGET)

    start = times["Xác nhận"][0]
    assert [round(at - start) for at in times["Xác nhận"]] == list(range(0, 30, 3))
    assert 30 <= fake_time[0] - start < 30.1


@pytest.mark.parametrize(
    "answer",
    [
        [("ticket", 125)],  # the page unchanged until the ticket shows after 2.5 s
        [("loading", 145), ("ticket", 55)],  # the ticket built from 2.9 s, shown at 4 s
    ],
)
def test_a_confirm_the_app_took_is_not_tapped_again(answer, fake_time):
    app = booking_app()
    app.taps_to[("confirm_ticked", "Xác nhận")] = answer  # 20 ms a read

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps == FULL_ROUND
    assert app.screen == "ticket"


def test_book_taps_venue_screen_when_shown():
    app = booking_app(via_venue=True)

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps[4] == "Origami Grand Park"
    assert app.screen == "ticket"


@pytest.mark.parametrize(
    "answer",
    [
        [("courts", 2)],  # the venue screen read again right after the tap, 2026-10-23
        [("loading", 10), ("courts", 25)],  # built in between, as on 2026-10-17
    ],
)
def test_venue_tap_waits_for_the_court_list(answer):
    app = booking_app(via_venue=True)
    app.taps_to[("venue", "Origami Grand Park")] = answer

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps[4:6] == ["Origami Grand Park", "S10 - Sân tennis"]
    assert app.screen == "ticket"


def test_a_swallowed_venue_tap_is_tapped_again():
    app = booking_app(via_venue=True)
    app.swallow["Origami Grand Park"] = 1

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps[4:7] == ["Origami Grand Park", "Origami Grand Park", "S10 - Sân tennis"]
    assert app.screen == "ticket"


def test_an_app_in_english_taps_the_venue_under_its_heading():
    app = booking_app(via_venue=True, english=True)
    app.taps_to[("venue", "Origami Grand Park")] = [("courts", 2)]  # as on 2026-10-23 06:00
    booker = prepared(app)

    booker.book("11:00 - 12:00", TARGET)

    assert app.taps[3:6] == ["Next", "Origami Grand Park", "S10 - Sân tennis"]
    assert app.screen == "ticket"


def test_a_venue_heading_without_its_venue_yet_is_read_again():
    app = booking_app(via_venue=True)
    app.screens["venue_heading"] = [VENUE_LIST]  # 8 of 30 reads by 2026-10-23
    app.taps_to[("calendar_selected", "Tiếp tục")] = ["venue_heading", ("venue", 3)]

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps[3:6] == ["Tiếp tục", "Origami Grand Park", "S10 - Sân tennis"]
    assert app.screen == "ticket"


def test_a_single_venue_is_tapped_whatever_its_name():
    app = booking_app(via_venue=True)
    app.screens["venue"] = [VENUE_LIST, node("Khu B_ Sân tennis", VENUE[1])]
    app.taps_to[("venue", "Khu B_ Sân tennis")] = "courts"

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps[4] == "Khu B_ Sân tennis"
    assert app.screen == "ticket"


def test_of_several_venues_the_one_naming_the_keyword_is_tapped():
    app = booking_app(via_venue=True)
    app.screens["venue"] = [
        VENUE_LIST,
        node("CX_ Sân tennis", (35, 1024, 505, 1134)),
        node("BCX_ Sân tennis", (35, 1157, 505, 1267)),
    ]
    app.taps_to[("venue", "BCX_ Sân tennis")] = "courts"

    Booker(app, Config(venue_keyword="BCX")).book("11:00 - 12:00", TARGET)

    assert app.taps[4] == "BCX_ Sân tennis"
    assert app.screen == "ticket"


BS_VENUES = [  # read on 2026-10-27 at 09:00, BE full
    VENUE_LIST,
    node("BE _ Sân tennis\nHết chỗ", (35, 1024, 505, 1134)),
    node("BS _ Sân tennis", (35, 1148, 505, 1258)),
]


def court_app(court, venues=BS_VENUES):
    """Return the booking app of ``court``, listed under one of ``venues``."""
    app = booking_app(
        via_venue=True, courts=[node(court, COURTS[0][1])], shown=(details(court=court),)
    )
    app.screens["venue"] = venues
    app.screens["details"][0] = node(court, (116, 975, 274, 1004), False)
    app.taps_to[("courts", court)] = "details"
    return app


@pytest.mark.parametrize(
    ("venues", "court", "venue"),
    [
        (BS_VENUES, "CX2 - Sân tennis 01", "BS _ Sân tennis"),
        (
            [VENUE_LIST, node("BE _ Sân tennis", BS_VENUES[1][1]), BS_VENUES[2]],
            "BE7 - Sân tennis",
            "BE _ Sân tennis",
        ),
    ],
    ids=["BS", "BE"],
)
def test_of_several_venues_the_one_of_the_court_is_tapped(venues, court, venue):
    app = court_app(court, venues)
    app.taps_to[("venue", venue)] = "courts"

    booker = Booker(app, Config(court=court))
    booker.book("11:00 - 12:00", TARGET)

    assert app.taps[4:6] == [venue, court]
    assert booker.commands == 16 + 2  # the venue tapped, the court list read
    assert app.screen == "ticket"


def test_a_full_venue_fails_the_round_at_once():
    app = court_app("BE7 - Sân tennis")

    with pytest.raises(SlotUnavailableError, match="Venue BE _ Sân tennis is fully booked"):
        Booker(app, Config(court="BE7 - Sân tennis")).book("11:00 - 12:00", TARGET)

    assert app.taps[-1] == "Tiếp tục"  # the venue is not tapped


def test_a_court_typed_by_hand_takes_the_venue_naming_the_keyword():
    app = court_app("BCX4 - Sân tennis")
    app.taps_to[("venue", "BS _ Sân tennis")] = "courts"

    config = Config(court="BCX4 - Sân tennis", venue_keyword="BS")
    Booker(app, config).book("11:00 - 12:00", TARGET)

    assert app.taps[4] == "BS _ Sân tennis"


def test_a_court_list_heading_without_the_court_yet_is_read_again():
    app = booking_app()
    app.screens["courts_heading"] = [COURT_LIST, COURTS[1]]  # S6 missing in one read, 2026-10-18
    app.taps_to[("calendar_selected", "Tiếp tục")] = ["courts_heading", ("courts", 3)]

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps == FULL_ROUND
    assert app.screen == "ticket"


def test_a_court_missing_from_the_court_list_fails_the_round_after_the_timeout(fake_time):
    app = booking_app(courts=[COURTS[1]])

    with pytest.raises(ElementNotFoundError, match="'S10 - Sân tennis' is not on the court list"):
        Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps == FULL_ROUND[:4]
    assert fake_time[0] >= 30


def test_the_details_page_is_awaited_until_its_continue_button_is_enabled():
    app = booking_app()
    app.screens["details_building"] = [  # 24 reads by 2026-10-23
        node("S10 - Sân tennis", (116, 975, 274, 1004), False),
        RESIDENTS,
        node("Tiếp tục", CONTINUE[1], False),
    ]
    app.taps_to[("courts", "S10 - Sân tennis")] = ["details_building", ("details", 3)]

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps == FULL_ROUND
    assert app.screen == "ticket"


def refusing_app(
    english=False, notice=TAKEN_NOTICE, after=("confirm_ticked", "Xác nhận"), **options
):
    """Answer the tap ``after`` with ``notice``, by default "Xác nhận" with the slot taken."""
    app = booking_app(**options)
    app.screens["notice"] = notice
    app.taps_to[after] = "notice"
    app.backs_to["notice"] = after[0]
    return in_english(app) if english else app


def test_notice_after_confirming_fails_the_round_with_its_message():
    app = refusing_app()
    booker = Booker(app, Config())

    with pytest.raises(BookingRejectedError, match=f"refused the booking: {TAKEN_MESSAGE}") as e:
        booker.book("11:00 - 12:00", TARGET)

    assert not isinstance(e.value, QuotaFullError)
    assert app.taps == FULL_ROUND
    assert booker.commands == 16


def test_the_quota_notice_after_confirming_fails_the_round_as_quota_full():
    app = refusing_app(notice=NOTICE)
    booker = Booker(app, Config())

    with pytest.raises(QuotaFullError, match=f"^Booking quota used up: {QUOTA_MESSAGE}$"):
        booker.book("11:00 - 12:00", TARGET)

    assert app.taps == FULL_ROUND
    assert booker.commands == 16


def test_the_quota_notice_after_the_calendar_fails_the_round_at_once(fake_time):
    app = refusing_app(notice=NOTICE, after=("calendar_selected", "Tiếp tục"))
    booker = Booker(app, Config())

    with pytest.raises(QuotaFullError, match=f"^Booking quota used up: {QUOTA_MESSAGE}$"):
        booker.book("11:00 - 12:00", TARGET)

    assert app.taps == FULL_ROUND[:4]
    assert app.calls == []  # the notice is left for the next round to close
    assert fake_time[0] < 1  # it waited `timeout` (30 s) for the courts before


def test_another_notice_after_the_calendar_fails_the_round_with_its_message():
    app = refusing_app(after=("calendar_selected", "Tiếp tục"))

    with pytest.raises(BookingRejectedError, match=f"refused the booking: {TAKEN_MESSAGE}") as e:
        Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert not isinstance(e.value, QuotaFullError)
    assert app.taps == FULL_ROUND[:4]


def test_the_quota_notice_after_the_utility_is_not_tapped_through():
    app = refusing_app(notice=NOTICE, after=("utilities", "Sân Tennis"))

    with pytest.raises(QuotaFullError, match=QUOTA_MESSAGE):
        Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps == ["Sân Tennis"]
    assert app.calls == []


def test_a_notice_after_tapping_confirm_again_leaves_the_outcome_unknown():
    app = refusing_app(notice=NOTICE)
    app.swallow = {"Xác nhận": 1}

    # The notice may answer the second tap of a booking the first one made; even the quota
    # notice: that booking may have used the quota up.
    with pytest.raises(
        BookingUnconfirmedError,
        match=f"a notice after 2 taps on 'Xác nhận': {QUOTA_MESSAGE}; an earlier tap may have",
    ):
        Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps == [*FULL_ROUND, "Xác nhận"]


def test_fully_booked_court_fails_the_round():
    app = booking_app(courts=[node("S10 - Sân tennis\nHết chỗ", (35, 1024, 505, 1144))])

    with pytest.raises(SlotUnavailableError, match="Court S10"):
        Booker(app, Config()).book("11:00 - 12:00", TARGET)


def test_fully_booked_slot_fails_the_round():
    app = booking_app()

    with pytest.raises(SlotUnavailableError, match="14:00 - 15:00 is fully booked"):
        Booker(app, Config()).book("14:00 - 15:00", TARGET)


def test_swallowed_tap_is_retried():
    app = booking_app()
    app.swallow = {"Sân Tennis": 1}

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps.count("Sân Tennis") == 2
    assert app.screen == "ticket"


def test_a_tap_swallowed_again_and_again_is_repeated_every_two_seconds(fake_time):
    app = booking_app()
    app.swallow = {"Sân Tennis": 7}  # five taps were the most before 0.8.2

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps.count("Sân Tennis") == 8
    assert app.screen == "ticket"
    assert 14 <= fake_time[0] < 16


@pytest.mark.parametrize(
    ("tapped", "shown"),
    [
        (("calendar_selected", "Tiếp tục"), "courts"),  # the court list after 12 s
        (("courts", "S10 - Sân tennis"), "details"),  # the details page after 20 s
    ],
)
def test_a_screen_the_app_loads_slowly_is_awaited_without_tapping_again(fake_time, tapped, shown):
    app = booking_app()
    dumps = 600 if shown == "courts" else 1000  # 20 ms a read
    app.taps_to[tapped] = ["loading", (shown, dumps)]

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps == FULL_ROUND  # the element left the screen: the app took the tap
    assert app.screen == "ticket"
    assert fake_time[0] >= dumps * 0.02  # 10 s were the most before 0.8.2


@pytest.mark.parametrize("timeout", [None, 15])  # the default, 30 s, and one not a 2 s multiple
def test_a_screen_that_never_shows_fails_the_round_after_the_timeout(fake_time, timeout):
    app = booking_app()
    app.taps_to[("calendar_selected", "Tiếp tục")] = "loading"
    tapped = {}
    click = app.click

    def timed_click(x, y, label=""):
        tapped.setdefault(label, fake_time[0])
        click(x, y, label)

    app.click = timed_click
    config = Config() if timeout is None else Config(timeout=timeout)

    with pytest.raises(NavigationError, match="Tapped 'Tiếp tục' but the next screen did not"):
        Booker(app, config).book("11:00 - 12:00", TARGET)

    assert app.taps == FULL_ROUND[:4]
    assert config.timeout <= fake_time[0] - tapped["Tiếp tục"] < config.timeout + 0.1


COURTS_MOVED = [  # the court list once the service info above it has loaded, 232 px higher
    node("Chọn vị trí/dịch vụ", (35, 725, 237, 760), False),
    node("S10 - Sân tennis", (35, 792, 505, 912)),
    node("S9 - Sân tennis\nHết chỗ", (35, 925, 505, 1045)),
]
OTHER_DETAILS = [node("S8 - Sân tennis", (116, 975, 274, 1004), False), RESIDENTS, CONTINUE]


def moving_courts_app(first_tap):
    """Move the court list under the first court tap, which leads to ``first_tap``.

    That is the details page of the court two places lower if it is free, as on 2026-10-17
    (S6 tapped, S9 opened), or the moved list if it is full and the tap did nothing.
    """
    app = booking_app()
    app.screens["courts_moved"] = COURTS_MOVED
    app.screens["details_other"] = OTHER_DETAILS
    app.taps_to[("courts", "S10 - Sân tennis")] = first_tap
    app.taps_to[("courts_moved", "S10 - Sân tennis")] = "details"
    app.backs_to["details_other"] = "courts_moved"
    return app


def test_another_court_opened_is_left_and_the_court_tapped_where_it_moved(caplog):
    caplog.set_level(logging.DEBUG, logger="court_booker.flow")
    app = moving_courts_app("details_other")
    booker = Booker(app, Config())

    booked = booker.book("11:00 - 12:00", TARGET)

    assert app.taps == [*FULL_ROUND[:5], "S10 - Sân tennis", *FULL_ROUND[5:]]
    assert app.calls == ["back"]
    assert "Tap 'S10 - Sân tennis' at (270, 852)" in caplog.text
    assert "The app opened another court than 'S10 - Sân tennis'" in caplog.text
    assert booked.shown_court == "S10 - Sân tennis"
    assert booker.commands == 16 + 4  # the other court's page, Back, the list, the tap


def test_court_moved_under_a_tap_that_opened_nothing_is_tapped_again_at_once(fake_time, caplog):
    caplog.set_level(logging.DEBUG, logger="court_booker.flow")
    app = moving_courts_app(("courts_moved", 2))

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps.count("S10 - Sân tennis") == 2
    assert "Tap 'S10 - Sân tennis' at (270, 852)" in caplog.text
    assert "moved on the court list under the tap" in caplog.text
    assert 0.6 <= fake_time[0] < 1.0  # not the 2 s a swallowed tap waits
    assert app.screen == "ticket"


def test_swallowed_court_tap_on_a_list_that_did_not_move_waits_two_seconds(fake_time):
    app = booking_app()
    app.swallow = {"S10 - Sân tennis": 1}

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps.count("S10 - Sân tennis") == 2
    assert fake_time[0] >= 2.0
    assert app.screen == "ticket"


def test_a_court_the_app_keeps_mixing_up_fails_the_round():
    app = moving_courts_app("details_other")
    app.taps_to[("courts_moved", "S10 - Sân tennis")] = "details_other"

    with pytest.raises(NavigationError, match=r"another court than 'S10 - Sân tennis' 5 time"):
        Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps.count("S10 - Sân tennis") == 5
    assert app.screen == "courts_moved"


def test_located_entry_makes_the_first_command_a_tap():
    app = booking_app()
    booker = Booker(app, Config())

    booker.locate_entry()
    app.ops.clear()
    booker.book("11:00 - 12:00", TARGET)

    assert app.ops[0] == ("click", "Sân Tennis")


def test_a_frozen_device_fails_the_round_instead_of_hanging_it():
    app = booking_app()
    frozen = threading.Event()
    app.taps_to[("details", "Tiếp tục")] = "frozen"  # MuMu froze after this tap on 2026-10-13
    app.screens["frozen"] = []
    reads = app.dump_hierarchy

    def dump_hierarchy(compressed=False):
        if app.screen == "frozen":
            frozen.wait()
        return reads(compressed)

    app.dump_hierarchy = dump_hierarchy
    booker = Booker(GuardedDevice(app, Watchdog(timeout=0.05)), Config())
    try:
        with pytest.raises(DeviceNotRespondingError, match="did not answer dump_hierarchy"):
            booker.book("11:00 - 12:00", TARGET)
    finally:
        frozen.set()

    assert app.taps == FULL_ROUND[:6]


def test_return_to_utilities_presses_back_from_ticket():
    app = booking_app(screen="ticket")

    Booker(app, Config()).return_to_utilities()

    assert app.calls == ["back"]
    assert app.screen == "utilities"


def test_return_after_a_refusal_presses_back_as_soon_as_each_screen_shows(fake_time):
    app = refusing_app(via_venue=True)
    # 2026-10-15: each Back shows a frame without labels, then the screen before.
    app.backs_to = {screen: ["loading", (before, 2)] for screen, before in app.backs_to.items()}
    app.screen = "notice"
    booker = Booker(app, Config())

    booker.return_to_utilities()

    assert app.screen == "utilities"
    # Notice, confirmation page, details, courts, venue, calendar.
    assert app.calls == ["back"] * 6
    assert booker.commands == 1 + 6 * 3  # per Back: the Back, the empty frame, the screen
    assert fake_time[0] < 0.5  # was 2 s per screen on the way


@pytest.mark.parametrize(
    "changed",
    [
        [*DAYS, *SLOTS, CONTINUE],  # the slots listed late
        [*DAYS, CONTINUE, node("6:01 AM", (6, 5, 50, 28), False)],  # the status bar's clock
    ],
)
def test_a_screen_that_changes_in_place_after_back_is_not_taken_for_the_next(changed):
    app = booking_app(screen="calendar")
    app.screens["calendar_changed"] = changed
    app.backs_to["calendar"] = [("calendar_changed", 1), ("utilities", 2)]

    Booker(app, Config()).return_to_utilities()

    assert app.calls == ["back"]  # a second Back would have left the utilities list
    assert app.taps == []
    assert app.screen == "utilities"


def test_a_back_the_app_missed_is_pressed_again_after_two_seconds(fake_time):
    app = booking_app(screen="details")
    press = app.press

    def miss_the_first_back(key):
        if app.calls:
            press(key)
        else:
            app.calls.append(key)

    app.press = miss_the_first_back

    Booker(app, Config()).return_to_utilities()

    assert app.calls == ["back"] * 4  # missed, then details, courts and calendar
    assert app.screen == "utilities"
    assert 2 <= fake_time[0] < 2.5


def test_return_to_utilities_warns_about_a_notice_it_closes(caplog):
    app = refusing_app(notice=NOTICE)
    app.screen = "notice"

    Booker(app, Config()).return_to_utilities()

    assert f"Closing a notice of the app: {QUOTA_MESSAGE}" in caplog.text
    assert app.screen == "utilities"


POPUP_X = (481, 493, 517, 529)
POPUP = [  # an event invitation over the home screen, read on 2026-11-17; Back leaves it open
    node("", (0, 0, 540, 1600)),
    node("", POPUP_X),
    node("", (23, 540, 517, 1080)),  # the image
    node("Không hiện lại", (331, 1096, 517, 1140)),
    node("", (331, 1096, 375, 1140)),  # its tick box
    node("9:46 AM", (6, 5, 50, 28), False),
]


def popup_app(screen="popup"):
    """Return the booking app with the popup over its home screen; its X closes it."""
    app = booking_app(screen=screen)
    app.screens["popup"] = POPUP
    app.taps_to[("popup", POPUP_X)] = "home"
    app.launches_to = ["home", ("popup", 2)]  # it showed 0.3-0.8 s after the home screen
    return app


UPDATE_BUTTON = (55, 908, 485, 963)
UPDATE_SCREEN = [  # Google Play's screen over the app, as a run read it on 2026-12-14
    node("Dismiss update dialog", (485, 55, 518, 88)),
    node("", UPDATE_BUTTON),  # "Update", without a label
    node("Google Play", (0, 1526, 540, 1567), False),
]
UPDATING = [node("Google Play", (0, 1526, 540, 1567), False)]  # the download going on
OLD = "    versionCode=184 minSdk=24 targetSdk=36\n    versionName=1.6.0\n"
NEW = "    versionCode=1989 minSdk=24 targetSdk=36\n    versionName=1.6.2\n"
MARKET = (
    "am start -a android.intent.action.VIEW"
    " -d market://details?id=com.vinhomes.resident -p com.android.vending"
)


def updating_app(versions, launches_to="update"):
    """Return the booking app asking to be updated; ``versions`` are what each read of its
    version gives, the last one again once they run out."""
    app = booking_app(screen="loading")
    app.screens["update"] = UPDATE_SCREEN
    app.screens["updating"] = UPDATING
    app.taps_to[("update", UPDATE_BUTTON)] = "updating"
    app.launches_to = launches_to
    told = list(versions)

    def shell(command):
        app.shells.append(command)
        if command.startswith("dumpsys package"):
            return told.pop(0) if len(told) > 1 else told[0]
        return ""

    app.shell = shell
    return app


def test_prepare_updates_the_app_google_play_asks_to_update(fake_time, caplog):
    app = updating_app([OLD, OLD, NEW])
    sink = MemorySink()

    with pytest.raises(AppNotReadyError, match=r"updated to 1\.6\.2 \(1989\): starting it again"):
        Booker(app, Config(), Reporter(sink)).prepare()

    assert app.taps == [UPDATE_BUTTON]
    assert MARKET not in app.shells  # it started by itself
    assert "The app asks to be updated (version 1.6.0 (184)): updating it" in caplog.text
    [event] = [event for event in sink.events if event.kind is EventKind.APP_UPDATED]
    assert event.data == {
        "version_from": "1.6.0 (184)",
        "version_to": "1.6.2 (1989)",
        "seconds": 10,
        "device": 0,
    }


def test_an_update_that_does_not_start_is_pushed_once_by_opening_the_app_s_page(fake_time):
    app = updating_app([OLD] * 20 + [NEW])

    with pytest.raises(AppNotReadyError, match="updated to"):
        Booker(app, Config()).prepare()

    assert app.shells.count(MARKET) == 1
    assert fake_time[0] >= flow._UPDATE_NUDGE


def test_an_update_that_never_ends_gives_up_the_try(fake_time):
    app = updating_app([OLD])

    with pytest.raises(AppNotReadyError, match="not updated in 600 s; update it in Google Play"):
        Booker(app, Config()).prepare()

    assert app.shells.count(MARKET) == 1


def test_an_update_going_on_is_waited_for_without_a_tap(fake_time):
    app = updating_app([OLD, NEW], launches_to="updating")

    with pytest.raises(AppNotReadyError, match="updated to"):
        Booker(app, Config()).prepare()

    assert app.taps == []


def test_an_update_asked_after_the_home_screen_is_made_too(monkeypatch, fake_time):
    monkeypatch.setattr(flow, "_POPUP_WAIT", 2.0)
    app = updating_app([OLD, NEW], launches_to=["home", ("update", 2)])

    with pytest.raises(AppNotReadyError, match="updated to"):
        Booker(app, Config()).prepare()

    assert app.taps == [UPDATE_BUTTON]


def test_the_update_button_is_the_right_one_of_two_without_a_label():
    screen = Screen(
        [
            Node("Dismiss update dialog", (590, 80, 630, 120), True),
            Node("", (20, 310, 160, 350), True),  # "Learn more"
            Node("", (170, 310, 310, 350), True),  # "Update"
        ]
    )

    assert flow._update_button(screen).box == (170, 310, 310, 350)


def test_a_version_not_told_is_none():
    app = booking_app()
    app.shell = lambda command: "Unable to find package: com.vinhomes.resident"

    assert Booker(app, Config()).app_version() is None


def test_a_popup_over_the_home_screen_is_closed_with_its_x(caplog):
    caplog.set_level(logging.INFO, logger="court_booker.flow")
    app = popup_app()

    Booker(app, Config()).locate_entry()  # 05:59 on 2026-11-17: Back alone failed

    assert app.taps == [POPUP_X, "Tiện ích"]  # never the tick box: the app's setting stays
    assert app.calls == []
    assert app.screen == "utilities"
    assert "Closing a popup of the app over the home screen" in caplog.text


def test_prepare_closes_a_popup_that_shows_after_the_home_screen(monkeypatch):
    monkeypatch.setattr(flow, "_POPUP_WAIT", 2.0)
    app = popup_app(screen="loading")

    Booker(app, Config()).prepare()

    assert app.taps == [POPUP_X]  # closed at the start, not when the run taps "Tiện ích"
    assert app.screen == "home"


def test_prepare_watches_for_a_popup_without_tapping_when_none_shows(monkeypatch, fake_time):
    monkeypatch.setattr(flow, "_POPUP_WAIT", 2.0)
    app = booking_app(screen="loading")

    Booker(app, Config()).prepare()

    assert app.taps == []
    assert app.screen == "home"
    assert fake_time[0] >= 2.0


def test_a_popup_that_shows_before_the_first_read_still_tells_the_language():
    app = popup_app(screen="loading")
    app.launches_to = "popup"
    booker = Booker(app, Config())

    booker.prepare()

    assert booker.language.name == "Vietnamese"
    assert app.taps == [POPUP_X]
    assert "back" not in app.calls
    assert app.screen == "home"


def test_a_popup_whose_x_the_app_missed_is_closed_again(fake_time):
    app = popup_app()
    app.swallow[POPUP_X] = 1

    Booker(app, Config()).return_to_home()

    assert app.taps == [POPUP_X, POPUP_X]
    assert app.calls == []
    assert app.screen == "home"


def test_the_popup_x_is_the_small_unlabelled_node_above_the_tick_box():
    booker = Booker(booking_app(), Config())

    assert booker.locate_popup_close(screen_of(POPUP)).box == POPUP_X
    assert booker.locate_popup_close(screen_of(NOTICE)) is None


PAYMENT = [  # the notice of bills due over the home screen, read on 2026-12-06
    node("", (0, 0, 540, 1600)),
    node("Thông báo thanh toán", (58, 758, 367, 795), False),
    node("Bạn đang có 5 hóa đơn tới hạn thanh toán", (58, 819, 462, 848), False),
    node("Bỏ qua", (58, 879, 264, 974)),
    node("Thanh toán", (276, 879, 482, 974)),
]


def payment_app(screen="payment"):
    """Return the booking app with the notice of bills due over its home screen."""
    app = booking_app(screen=screen)
    app.screens["payment"] = PAYMENT
    app.taps_to[("payment", "Bỏ qua")] = "home"
    app.backs_to["payment"] = "home"
    app.launches_to = ["home", ("payment", 2)]  # it showed 0.6 s after the home screen
    return app


def test_prepare_skips_the_notice_of_bills_due_that_shows_after_the_home_screen(
    monkeypatch, caplog
):
    caplog.set_level(logging.INFO, logger="court_booker.flow")
    monkeypatch.setattr(flow, "_POPUP_WAIT", 2.0)
    app = payment_app(screen="loading")

    Booker(app, Config()).prepare()

    assert app.taps == ["Bỏ qua"]  # never "Thanh toán"
    assert "back" not in app.calls
    assert app.screen == "home"
    assert "Closing a notice over the home screen with 'Bỏ qua'" in caplog.text


def test_the_notice_of_bills_due_before_the_first_read_still_tells_the_language():
    app = payment_app(screen="loading")
    app.launches_to = "payment"
    booker = Booker(app, Config())

    booker.prepare()

    assert booker.language.name == "Vietnamese"
    assert app.taps == ["Bỏ qua"]
    assert app.screen == "home"


def test_the_notice_of_bills_due_is_skipped_before_the_utilities_list():
    app = payment_app()

    Booker(app, Config()).locate_entry()

    assert app.taps == ["Bỏ qua", "Tiện ích"]
    assert app.calls == []
    assert app.screen == "utilities"


def test_the_notice_of_bills_due_after_logging_in_is_skipped_too(monkeypatch):
    monkeypatch.setattr(flow, "_POPUP_WAIT", 2.0)
    app = logged_out_app(after_login="payment")
    app.screens["payment"] = PAYMENT
    app.taps_to[("payment", "Bỏ qua")] = "home"

    Booker(app, Config(), login_for=lambda: SAVED).prepare()

    assert app.taps == ["Đăng nhập", "Bỏ qua", ACCOUNT_TAB, HOME_TAB]
    assert app.screen == "home"


def field(box, password=False):
    """Return a text field: no label, its text never in the dump the flow keeps."""
    return "", box, True, {"editable": True, "password": password}


PHONE_FIELD = (35, 426, 505, 492)
PASSWORD_FIELD = (35, 539, 505, 605)
LOGIN_BUTTON = (35, 797, 505, 892)
LOGIN = [  # the login screen of a logged-out app, read on 2026-11-18
    node("", (0, 0, 540, 1600)),
    node("Đăng nhập tài khoản", (35, 251, 379, 297)),
    node("VIE", (394, 44, 511, 110)),
    node("Vui lòng nhập thông tin của bạn", (35, 308, 386, 343), False),
    field(PHONE_FIELD),
    node("10/10", (459, 455, 505, 477), False),  # the phone field's count of digits
    field(PASSWORD_FIELD, password=True),
    node("", (439, 539, 505, 605)),  # show the password
    node("Quên mật khẩu", (321, 652, 505, 718)),
    node("Đăng nhập", LOGIN_BUTTON, False),  # disabled until a password is typed in
    node("Bạn chưa có tài khoản cư dân? ", (73, 970, 386, 999), False),
    node("Đăng ký", (386, 970, 467, 999)),
]
LOGIN_READY = [
    node("Đăng nhập", LOGIN_BUTTON) if found[0] == "Đăng nhập" else found for found in LOGIN
]
WRONG_PASSWORD = [  # the message grows the password field (2026-11-18)
    field((35, 539, 505, 632), password=True) if found[1] == PASSWORD_FIELD else found
    for found in LOGIN
] + [node("Sai mật khẩu. Vui lòng thử lại", (35, 610, 264, 632), False)]
LOGGED_OUT = [  # over the login screen at 05:45 on 2026-11-11: the account logged in elsewhere
    node("", (0, 0, 540, 1600)),
    node("Thông báo", (0, 33, 540, 1600), False),
    node("Phiên đăng nhập của bạn đã hết hạn. Vui lòng đăng nhập lại.", (46, 758, 494, 817), False),
    node("Đóng", (69, 841, 264, 936)),
    node("Đặt lại", (276, 841, 471, 936)),
]
SAVED = Login("0900000079", "mat-khau-bi-mat")


def logged_out_app(after_login="home"):
    """Return the booking app logged out: the notice, then the login; ``after_login`` next."""
    app = booking_app(screen="loading")
    app.screens.update(login=LOGIN, login_ready=LOGIN_READY, logged_out=LOGGED_OUT)
    app.screens["wrong"] = WRONG_PASSWORD
    app.launches_to = [("loading", 1), "logged_out"]
    app.backs_to["logged_out"] = "login"
    app.types_to[("login", PASSWORD_FIELD)] = "login_ready"
    app.taps_to[("login_ready", "Đăng nhập")] = after_login
    return app


def test_a_logged_out_app_logs_in_again_with_the_saved_login(caplog):
    caplog.set_level(logging.DEBUG, logger="court_booker")
    app = logged_out_app()
    sink = MemorySink()

    Booker(app, Config(), Reporter(sink), login_for=lambda: SAVED).prepare()

    assert app.screen == "home"
    assert app.typed == [
        ("login", PHONE_FIELD, SAVED.phone),
        ("login", PASSWORD_FIELD, SAVED.password),
    ]
    assert app.taps == ["Đăng nhập", ACCOUNT_TAB, HOME_TAB]
    assert app.calls == ["app_stop", "app_start", "back"]  # one Back, for the notice only
    assert EventKind.LOGGED_IN in [event.kind for event in sink.events]
    assert "Closing a notice of the app: Phiên đăng nhập" in caplog.text
    assert "09••••••79" in caplog.text
    assert SAVED.phone not in caplog.text
    assert SAVED.password not in caplog.text


def test_the_right_account_is_left_alone(caplog):
    caplog.set_level(logging.DEBUG, logger="court_booker")
    app = booking_app(screen="loading")
    sink = MemorySink()
    booker = Booker(app, Config(), Reporter(sink), login_for=lambda: SAVED)

    booker.prepare()

    assert app.screen == "home"
    assert app.taps == [ACCOUNT_TAB, HOME_TAB]
    assert app.typed == []
    (checked,) = [event for event in sink.events if event.kind is EventKind.ACCOUNT_CHECKED]
    assert checked.data == {"phone": "09••••••79", "switched": False, "device": 0}
    assert SAVED.phone not in caplog.text

    booker.prepare(restart=True)  # a repair: the account cannot have changed
    assert app.taps == [ACCOUNT_TAB, HOME_TAB]


def test_without_a_saved_login_the_account_is_not_read():
    app = booking_app(screen="loading")
    Booker(app, Config(), login_for=lambda: None).prepare()
    assert app.taps == []


def wrong_account_app(phone="0911111111", after_login="home"):
    """Return the booking app logged in with ``phone``, and SAVED's account after a login."""
    app = booking_app(screen="loading")
    app.screens.update(login=LOGIN, login_ready=LOGIN_READY, wrong=WRONG_PASSWORD)
    app.screens["other"] = account_page(phone)
    app.screens["ask"] = LOG_OUT_DIALOG
    app.screens["home_after"] = app.screens["home"]
    app.launches_to = [("loading", 1), "home"]
    app.taps_to[("home", ACCOUNT_TAB)] = "other"
    app.taps_to[("other", HOME_TAB)] = "home"
    app.taps_to[("other", "Đăng xuất")] = ("ask", 2)
    app.taps_to[("ask", "Đồng ý")] = ("login", 3)
    app.types_to[("login", PASSWORD_FIELD)] = "login_ready"
    app.taps_to[("login_ready", "Đăng nhập")] = after_login
    app.taps_to[("home_after", ACCOUNT_TAB)] = "account"
    return app


def test_another_account_is_logged_out_and_the_saved_one_in(caplog):
    caplog.set_level(logging.DEBUG, logger="court_booker")
    app = wrong_account_app(after_login="home_after")
    sink = MemorySink()

    Booker(app, Config(), Reporter(sink), login_for=lambda: SAVED).prepare()

    assert app.taps == [
        ACCOUNT_TAB, "Đăng xuất", "Đồng ý", "Đăng nhập", ACCOUNT_TAB, HOME_TAB
    ]  # fmt: skip
    assert app.labels == app.taps  # each tap names its element: never a place
    assert [text for _, _, text in app.typed] == [SAVED.phone, SAVED.password]
    (checked,) = [event for event in sink.events if event.kind is EventKind.ACCOUNT_CHECKED]
    assert checked.data == {"phone": "09••••••79", "switched": True, "device": 0}
    assert "logged in with 09••••••11, not with the saved login (09••••••79)" in caplog.text
    for secret in ("0911111111", SAVED.phone, SAVED.password):
        assert secret not in caplog.text


def test_switch_account_logs_another_account_in_from_any_screen():
    """The check machine: a customer's account for a task, then the machine's own again."""
    app = wrong_account_app(after_login="home_after")
    sink = MemorySink()
    booker = Booker(app, Config(), Reporter(sink), login_for=lambda: Login("0911111111", "p"))
    booker.prepare()  # the customer's account, logged in already
    app.screen = "other"  # the task left the app anywhere

    booker.switch_account(lambda: SAVED)

    assert app.screen == "home"
    assert app.taps == [
        ACCOUNT_TAB, HOME_TAB,
        ACCOUNT_TAB, "Đăng xuất", "Đồng ý", "Đăng nhập", ACCOUNT_TAB, HOME_TAB,
    ]  # fmt: skip
    assert app.calls.count("app_stop") == 2  # restarted, whatever screen it was on
    checks = [event.data for event in sink.events if event.kind is EventKind.ACCOUNT_CHECKED]
    assert checks == [
        {"phone": "09••••••11", "switched": False, "device": 0},
        {"phone": "09••••••79", "switched": True, "device": 0},
    ]


def test_an_account_that_stays_another_one_books_nothing():
    app = wrong_account_app(after_login="home")  # the other account again
    with pytest.raises(WrongAccountError, match="09••••••11 after logging in") as raised:
        Booker(app, Config(), login_for=lambda: SAVED).prepare()
    assert app.taps.count("Đăng nhập") == 1
    assert failure_reason(str(raised.value)).startswith("Không chắc Vinhomes")


def test_a_refused_password_after_the_change_stops_at_once():
    app = wrong_account_app(after_login="wrong")
    with pytest.raises(LoginFailedError, match="refused the saved login"):
        Booker(app, Config(), login_for=lambda: SAVED).prepare()
    assert app.taps.count("Đăng nhập") == 1


def test_the_account_is_never_deleted():
    """Its button is right above "Đăng xuất"; the dialog of another question is not confirmed."""
    app = wrong_account_app()
    app.screens["ask"] = [
        node("Xóa tài khoản", (0, 33, 540, 1600), False),
        node("Bạn có muốn xóa tài khoản?", (46, 773, 494, 803), False),
        node("Đồng ý", (276, 827, 471, 921)),
    ]
    with pytest.raises(AppNotReadyError):
        Booker(app, Config(timeout=0.1), login_for=lambda: SAVED).prepare()
    assert "Đồng ý" not in app.taps
    assert "Xóa tài khoản" not in app.taps


@pytest.mark.parametrize("shown", ["0900 000 079", "+84900000079", "0900.000.079", "84900000079"])
def test_the_number_is_the_same_however_it_is_written(shown):
    app = booking_app(screen="loading")
    app.screens["account"] = account_page(shown)
    Booker(app, Config(), login_for=lambda: SAVED).prepare()
    assert app.taps == [ACCOUNT_TAB, HOME_TAB]


def unread(seen, hidden="Chào bạn"):
    """Prepare twice on an account tab without a number, as the supervisor would."""
    app = booking_app(screen="loading")
    app.screens["account"] = account_page(hidden)
    booker = Booker(app, Config(), login_for=lambda: SAVED, account_seen=lambda: seen)
    with pytest.raises(AppNotReadyError, match="did not show") as first:
        booker.prepare()
    assert not isinstance(first.value, WrongAccountError)  # worth another try
    return app, booker


def test_a_number_not_read_goes_on_with_the_account_seen_before(fake_time):
    app, booker = unread(SAVED.masked_phone)
    with pytest.raises(AppNotReadyError, match="Restarting the app"):
        booker.prepare(restart=True)
    booker.prepare(restart=True)
    assert app.screen == "home"
    assert app.typed == []


@pytest.mark.parametrize("seen", [None, "09••••••11"])
def test_a_number_not_read_books_nothing_with_an_account_never_seen(fake_time, seen):
    app, booker = unread(seen)
    with pytest.raises(WrongAccountError, match="no earlier run saw") as raised:
        booker.prepare(restart=True)
    assert failure_reason(str(raised.value)).startswith("Không chắc Vinhomes")
    assert app.typed == []


def test_an_account_tab_that_does_not_open_is_like_a_number_not_read(fake_time):
    app = booking_app(screen="loading")
    del app.taps_to[("home", ACCOUNT_TAB)]
    booker = Booker(app, Config(timeout=0.1), login_for=lambda: SAVED)
    with pytest.raises(AppNotReadyError, match="did not show"):
        booker.prepare()


def test_a_session_found_over_at_the_account_tab_is_made_ready_again():
    """The home screen shows from the app's store; the notice came seconds later (2026-11-22)."""
    app = logged_out_app()
    app.launches_to = [("loading", 1), "home"]
    app.taps_to[("home", ACCOUNT_TAB)] = "logged_out"
    booker = Booker(app, Config(), login_for=lambda: SAVED)
    with pytest.raises(AppNotReadyError, match="logged out while"):
        booker.prepare()
    app.launches_to = [("loading", 1), "logged_out"]
    app.taps_to[("home", ACCOUNT_TAB)] = "account"
    booker.prepare(restart=True)
    assert app.screen == "home"
    assert [text for _, _, text in app.typed] == [SAVED.phone, SAVED.password]


@pytest.mark.parametrize(
    ("seen", "read"), [("09••••••79", False), ("09••••••11", True), (None, True)]
)
def test_near_the_start_the_account_seen_before_is_not_read_again(seen, read):
    app = booking_app(screen="loading")
    booker = Booker(app, Config(), login_for=lambda: SAVED, account_seen=lambda: seen)
    booker.hurry = True
    booker.prepare()
    assert (ACCOUNT_TAB in app.taps) is read


def test_the_account_is_read_in_english_too():
    app = booking_app(screen="loading", english=True)
    english = {
        HOME_TAB: "Home\nTab 1 of 2",
        ACCOUNT_TAB: "Account\nTab 2 of 2",
        "Đăng xuất": "Log out",
        "Xóa tài khoản": "Delete account",
        "Đồng ý": "Agree",
        "Đăng nhập": "Login",
        "Tiện ích": "Utilities",
    }

    def translated(nodes):
        return [(english.get(found[0], found[0]), *found[1:]) for found in nodes]

    other = wrong_account_app(after_login="home_after")
    for name in ("home", "home_after", "other", "account", "ask", "login", "login_ready"):
        app.screens[name] = translated(other.screens[name])
    for (screen, label), target in other.taps_to.items():
        app.taps_to[(screen, english.get(label, label))] = target
    app.types_to = other.types_to
    app.launches_to = [("loading", 1), "home"]
    Booker(app, Config(), login_for=lambda: SAVED).prepare()
    account_tab, home_tab = english[ACCOUNT_TAB], english[HOME_TAB]
    assert app.taps == [account_tab, "Log out", "Agree", "Login", account_tab, home_tab]


def test_no_log_holds_a_phone_number(caplog):
    caplog.set_level(logging.DEBUG, logger="court_booker")
    app = booking_app(screen="account")
    flow.log_screen(Booker(app, Config()).snapshot(), "Last screen read")
    assert "09••••••79" in caplog.text
    assert SAVED.phone not in caplog.text


def test_without_a_saved_login_the_run_stops_at_once(fake_time):
    app = logged_out_app()

    with pytest.raises(LoggedOutError, match="log in again on MuMu 0") as raised:
        Booker(app, Config(), login_for=lambda: None).prepare()

    assert failure_reason(str(raised.value)).startswith("App Vinhomes bị đăng xuất")

    assert fake_time[0] < 5  # was the whole boot_timeout, 180 s, on 2026-11-11
    assert app.typed == []
    assert "back" in app.calls and app.calls.count("back") == 1


def test_a_refused_password_is_never_typed_again():
    app = logged_out_app(after_login="wrong")

    with pytest.raises(
        LoginFailedError, match=r"refused the saved login: Sai mật khẩu\."
    ) as raised:
        Booker(app, Config(), login_for=lambda: SAVED).prepare()

    words = "App từ chối tài khoản đã lưu: Sai mật khẩu. Vui lòng thử lại"
    assert failure_reason(str(raised.value)) == words

    assert app.taps == ["Đăng nhập"]  # once: the app locks an account after 5 wrong passwords


class FakeRefusals:
    """The saved logins the app refused, by phone number, as :mod:`court_booker.refusals`."""

    def __init__(self, refused=None):
        self.refused = dict(refused or {})
        self.recorded = []

    def refused_at(self, login):
        return self.refused.get(login.phone)

    def record(self, login):
        self.recorded.append(login)


def test_a_wrong_password_is_kept_as_refused():
    app = logged_out_app(after_login="wrong")  # "Sai mật khẩu. Vui lòng thử lại"
    refusals = FakeRefusals()

    with pytest.raises(LoginRefusedError, match="refused the saved login: Sai mật khẩu"):
        Booker(app, Config(), login_for=lambda: SAVED, refusals=refusals).prepare()

    assert refusals.recorded == [SAVED]
    assert app.taps == ["Đăng nhập"]


def test_the_notice_of_a_wrong_login_is_kept_as_refused():
    """The notice read on 2026-12-27, when a customer had changed their password."""
    app = logged_out_app(after_login="refused")
    message = "Tên đăng nhập hoặc mật khẩu không đúng"
    app.screens["refused"] = [
        (message if found[0] == QUOTA_MESSAGE else found[0], *found[1:]) for found in NOTICE
    ]
    refusals = FakeRefusals()

    with pytest.raises(LoginRefusedError):
        Booker(app, Config(), login_for=lambda: SAVED, refusals=refusals).prepare()

    assert refusals.recorded == [SAVED]


def test_a_server_error_after_the_login_is_not_kept_as_refused():
    """A 503 notice ended the login on 2026-12-06: the password may be right."""
    app = logged_out_app(after_login="refused")
    message = '503 Service Temporarily Unavailable on POST request for "https://vh.vinhomes.vn"'
    app.screens["refused"] = [
        (message if found[0] == QUOTA_MESSAGE else found[0], *found[1:]) for found in NOTICE
    ]
    refusals = FakeRefusals()

    with pytest.raises(LoginFailedError, match="503") as raised:
        Booker(app, Config(), login_for=lambda: SAVED, refusals=refusals).prepare()

    assert not isinstance(raised.value, LoginRefusedError)
    assert refusals.recorded == []


def test_a_login_refused_before_is_not_typed_again(fake_time):
    app = logged_out_app()
    refusals = FakeRefusals({SAVED.phone: "2026-12-27T01:09:20"})

    with pytest.raises(LoginRefusedError, match="refused before") as raised:
        Booker(app, Config(), login_for=lambda: SAVED, refusals=refusals).prepare()

    assert failure_reason(str(raised.value)).startswith("Mật khẩu đã lưu bị từ chối trước đó")
    assert app.typed == [] and app.taps == []
    assert SAVED.phone not in str(raised.value)
    assert refusals.recorded == []


def test_another_account_stays_logged_in_when_the_saved_login_was_refused():
    """The check is made before the logout, so the app is left as it was."""
    app = wrong_account_app(after_login="home_after")
    refusals = FakeRefusals({SAVED.phone: "2026-12-27T01:09:20"})

    with pytest.raises(LoginRefusedError):
        Booker(app, Config(), login_for=lambda: SAVED, refusals=refusals).prepare()

    assert "Đăng xuất" not in app.taps
    assert app.typed == []


def test_a_login_refused_for_another_account_is_typed_in():
    app = logged_out_app()
    refusals = FakeRefusals({"0911111111": "2026-12-27T01:09:20"})

    Booker(app, Config(), login_for=lambda: SAVED, refusals=refusals).prepare()

    assert app.screen == "home"
    assert [text for _, _, text in app.typed] == [SAVED.phone, SAVED.password]


def test_a_login_tap_the_app_missed_is_tapped_again(fake_time):
    app = logged_out_app()
    app.swallow["Đăng nhập"] = 1  # 2026-11-18: a tap right after the button turned did nothing

    Booker(app, Config(), login_for=lambda: SAVED).prepare()

    assert app.taps == ["Đăng nhập", "Đăng nhập", ACCOUNT_TAB, HOME_TAB]
    assert app.screen == "home"


def test_a_login_the_server_takes_long_to_answer_is_sent_once(fake_time):
    """On 2026-11-22 the login screen stayed as it was for 7-9 s after the tap."""
    app = logged_out_app(after_login=[("home", 450)])  # a read each 0.02 s: 9 s

    Booker(app, Config(), login_for=lambda: SAVED).prepare()

    assert app.taps == ["Đăng nhập", ACCOUNT_TAB, HOME_TAB]
    assert 7 < fake_time[0] < 20


def test_a_login_screen_that_never_changes_gets_two_taps_at_most(fake_time):
    app = logged_out_app()
    app.swallow["Đăng nhập"] = 99

    with pytest.raises(LoginStalledError, match=r"40 s .*\(2 tap\(s\)\)") as raised:
        Booker(app, Config(), login_for=lambda: SAVED).prepare()

    assert failure_reason(str(raised.value)) == "Chưa tự đăng nhập lại được"
    assert not isinstance(raised.value, LoginFailedError)  # no refusal: repaired, not final
    assert app.taps == ["Đăng nhập"] * 2


def test_a_stalled_login_is_sent_again_after_the_restart(fake_time):
    app = logged_out_app()
    app.swallow["Đăng nhập"] = 2  # the frozen MuMu took neither tap (2026-12-10)
    booker = Booker(app, Config(), login_for=lambda: SAVED)
    with pytest.raises(LoginStalledError):
        booker.prepare()

    booker.prepare(restart=True)

    assert app.screen == "home"
    assert app.taps[:3] == ["Đăng nhập"] * 3


def test_a_notice_after_the_login_refuses_it():
    app = logged_out_app(after_login="refused")
    message = "Tài khoản hoặc mật khẩu không đúng"
    app.screens["refused"] = [
        (message if found[0] == QUOTA_MESSAGE else found[0], *found[1:]) for found in NOTICE
    ]

    with pytest.raises(LoginFailedError, match=message):
        Booker(app, Config(), login_for=lambda: SAVED).prepare()

    assert app.taps == ["Đăng nhập"]
    assert app.calls.count("back") == 1


def expired_after_login(app, second="home"):
    """The old session's notice over the first login sent (21:07 on 2026-12-02); ``second``
    after the login typed in again."""
    app.taps_to[("login_ready", "Đăng nhập")] = "expired"
    app.screens.update(expired=LOGGED_OUT, login_again=LOGIN, login_again_ready=LOGIN_READY)
    app.backs_to["expired"] = "login_again"
    app.types_to[("login_again", PASSWORD_FIELD)] = "login_again_ready"
    app.taps_to[("login_again_ready", "Đăng nhập")] = second
    return app


def test_the_notice_that_the_old_session_expired_over_the_login_is_closed_and_login_sent_again(
    caplog,
):
    caplog.set_level(logging.DEBUG, logger="court_booker")
    app = expired_after_login(logged_out_app())
    sink = MemorySink()

    Booker(app, Config(), Reporter(sink), login_for=lambda: SAVED).prepare()

    assert app.screen == "home"
    assert app.taps == ["Đăng nhập", "Đăng nhập", ACCOUNT_TAB, HOME_TAB]
    assert [typed[2] for typed in app.typed] == [SAVED.phone, SAVED.password] * 2
    assert app.calls == ["app_stop", "app_start", "back", "back"]
    assert EventKind.LOGGED_IN in [event.kind for event in sink.events]
    assert "The notice that the session expired came after the login" in caplog.text


def test_the_old_session_notice_closed_on_the_home_screen_needs_no_second_login():
    app = expired_after_login(logged_out_app())
    app.backs_to["expired"] = "home"  # the login sent before the notice went through

    Booker(app, Config(), login_for=lambda: SAVED).prepare()

    assert app.taps == ["Đăng nhập", ACCOUNT_TAB, HOME_TAB]
    assert len(app.typed) == 2


def test_the_old_session_notice_again_after_the_second_login_refuses_it():
    app = expired_after_login(logged_out_app(), second="expired")

    with pytest.raises(LoginFailedError, match="refused the saved login: Phiên đăng nhập"):
        Booker(app, Config(), login_for=lambda: SAVED).prepare()

    assert app.taps == ["Đăng nhập", "Đăng nhập"]  # never a third


def test_a_login_button_that_stays_disabled_taps_nothing():
    app = logged_out_app()
    del app.types_to[("login", PASSWORD_FIELD)]

    with pytest.raises(LoginFailedError, match="'Đăng nhập' stayed disabled") as raised:
        Booker(app, Config(), login_for=lambda: SAVED).prepare()

    assert failure_reason(str(raised.value)) == "Chưa tự đăng nhập lại được"

    assert app.taps == []


def test_the_popup_after_logging_in_is_closed_too(monkeypatch):
    monkeypatch.setattr(flow, "_POPUP_WAIT", 2.0)
    app = logged_out_app(after_login="popup")
    app.screens["popup"] = POPUP
    app.taps_to[("popup", POPUP_X)] = "home"

    Booker(app, Config(), login_for=lambda: SAVED).prepare()

    assert app.taps == ["Đăng nhập", POPUP_X, ACCOUNT_TAB, HOME_TAB]
    assert app.screen == "home"


def test_a_login_screen_without_the_notice_logs_in_too():
    app = logged_out_app()
    app.launches_to = "login"

    Booker(app, Config(), login_for=lambda: SAVED).prepare()

    assert app.screen == "home"
    assert "back" not in app.calls  # Back on the login screen would leave the app


def test_the_phone_field_s_count_is_no_message():
    booker = Booker(booking_app(), Config())

    assert booker._field_message(screen_of(LOGIN)) is None
    assert booker._field_message(screen_of(WRONG_PASSWORD)) == "Sai mật khẩu. Vui lòng thử lại"


def screen_of(nodes):
    return Screen(
        [
            Node(
                desc,
                box,
                clickable,
                field=bool(rest and rest[0].get("editable")),
                password=bool(rest and rest[0].get("password")),
            )
            for desc, box, clickable, *rest in nodes
        ]
    )


def test_notice_text_reads_the_dialog_message():
    booker = Booker(booking_app(), Config())

    assert booker.notice_text(screen_of(NOTICE)) == QUOTA_MESSAGE


def test_notice_text_ignores_a_label_without_buttons_inside():
    booker = Booker(booking_app(), Config())
    tab = node("Thông báo", (400, 1500, 500, 1580))

    assert booker.notice_text(screen_of([node("Tiện ích", (200, 1500, 340, 1580)), tab])) is None
    assert booker.notice_text(screen_of(CONFIRM_PAGE)) is None


def test_select_slot_scrolls_until_slot_is_shown():
    # Small screen: the slot is not built at first, then clipped above the button.
    stages = [
        [node("10:00 - 11:00", (38, 780, 263, 860))],
        [node("10:00 - 11:00", (38, 700, 263, 780)), node("11:00 - 12:00", (277, 860, 502, 879))],
        [node("10:00 - 11:00", (38, 620, 263, 700)), node("11:00 - 12:00", (277, 700, 502, 780))],
    ]
    small_continue = node("Tiếp tục", (35, 885, 505, 951))
    app = FakeApp({"calendar": stages[0] + [small_continue]}, {}, {}, "calendar")

    def advance(app):
        app.screens["calendar"] = stages[min(app.swipes, 2)] + [small_continue]

    app.on_swipe = advance

    Booker(app, Config()).select_slot("11:00 - 12:00")

    assert app.swipes == 2
    assert app.ops[-1] == ("click", "11:00 - 12:00")
    # Swipes run down the middle of the portrait screen read from the dump.
    assert app.swipe_args[0][:4] == (270.0, 992.0, 270.0, 608.0)


DISABLED_CONTINUE = node("Tiếp tục", CONTINUE[1], False)  # the slot list at 06:00:10, 2026-10-19


def test_the_slot_is_tapped_once_continue_is_enabled(caplog):
    caplog.set_level(logging.INFO, logger="court_booker.flow")
    app = booking_app()
    app.screens["slots_loading"] = [*DAYS, *SLOTS, DISABLED_CONTINUE]
    app.taps_to[("calendar", DAY_11)] = ["slots_loading", ("calendar_slots", 3)]
    booker = Booker(app, Config())

    booker.book("11:00 - 12:00", TARGET)

    assert app.taps == FULL_ROUND  # a slot tapped on the list loading would lead nowhere
    assert app.screen == "ticket"
    assert booker.commands == 16 + 2  # the list read twice more
    assert "'Tiếp tục' enabled after 0.04 s" in caplog.text


def test_continue_enabled_only_by_the_slot_tap_still_books(fake_time, caplog):
    app = booking_app()
    app.screens["calendar_slots"] = [*DAYS, *SLOTS, DISABLED_CONTINUE]

    Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps == FULL_ROUND
    assert app.screen == "ticket"
    assert "'Tiếp tục' still disabled after 2 s; tapping the slot anyway" in caplog.text


def test_continue_that_stays_disabled_fails_the_round():
    app = booking_app()
    app.screens["calendar_slots"] = [*DAYS, *SLOTS, DISABLED_CONTINUE]
    app.screens["calendar_selected"] = [*DAYS, *SLOTS, DISABLED_CONTINUE]

    with pytest.raises(ElementNotFoundError, match="'Tiếp tục' stayed disabled"):
        Booker(app, Config()).book("11:00 - 12:00", TARGET)

    assert app.taps == FULL_ROUND[:3]


def test_locate_checkbox_picks_small_node_level_with_caption():
    nodes = [*CONFIRM_PAGE, node("", (35, 1200, 79, 1244))]
    app = FakeApp({"confirm": nodes}, {}, {}, "confirm")
    screen = Screen.parse(app.dump_hierarchy())

    assert Booker(app, Config()).locate_checkbox(screen) == (57, 1345)


def test_prepare_restarts_app_and_stops_on_home():
    app = booking_app(screen="loading")

    Booker(app, Config()).prepare()

    assert app.calls == ["app_stop", "app_start"]
    assert app.taps == []
    assert app.screen == "home"


def test_prepare_keeps_running_app_and_goes_back_to_home():
    app = booking_app(screen="utilities")
    app.current = "com.vinhomes.resident"

    Booker(app, Config(restart_app=False)).prepare()

    assert app.calls == ["back"]
    assert app.taps == []
    assert app.screen == "home"


def test_a_check_of_the_home_screen_sends_two_commands_and_no_tap():
    app = booking_app(screen="home")
    app.current = "com.vinhomes.resident"
    booker = Booker(app, Config())

    booker.check_home()

    assert app.calls == [] and app.taps == []
    assert booker.commands == 2  # the app in front and one screen read


def test_a_check_brings_a_screen_the_app_left_back_home():
    app = booking_app(screen="utilities")
    app.current = "com.vinhomes.resident"

    Booker(app, Config()).check_home()

    assert app.calls == ["back"]
    assert app.screen == "home"


def test_a_check_finds_another_app_in_front():
    app = booking_app(screen="home")
    app.current = "com.android.launcher3"

    with pytest.raises(AppNotReadyError, match="no longer in front"):
        Booker(app, Config()).check_home()


def test_a_try_after_a_failed_prepare_restarts_the_app_even_without_restart_app():
    app = booking_app(screen="utilities")
    app.current = "com.vinhomes.resident"

    Booker(app, Config(restart_app=False)).prepare(restart=True)

    assert app.calls == ["app_stop", "app_start"]
    assert app.screen == "home"


def test_located_entry_opens_the_utilities_list_from_home_then_reads_it_again():
    app = booking_app(screen="home")
    booker = Booker(app, Config())

    booker.locate_entry()  # warm-up: tap the home screen's utilities button
    booker.locate_entry()  # just before the start: read only
    app.ops.clear()
    booker.book("11:00 - 12:00", TARGET)

    assert app.taps[:2] == ["Tiện ích", "Sân Tennis"]
    assert app.ops[0] == ("click", "Sân Tennis")


def test_prepare_turns_animations_and_banners_off_first():
    app = booking_app(screen="loading")

    Booker(app, Config()).prepare()

    assert app.shells == [
        "settings put global window_animation_scale 0; "
        "settings put global transition_animation_scale 0; "
        "settings put global animator_duration_scale 0; "
        "settings put global heads_up_notifications_enabled 0"
    ]


def test_animations_and_banners_that_stay_on_do_not_stop_the_run(caplog):
    class NoShellApp(FakeApp):
        def shell(self, command):
            raise RuntimeError("adb shell timeout")

    base = booking_app(screen="loading")
    app = NoShellApp(base.screens, base.taps_to, base.backs_to, "loading", base.launches_to)

    Booker(app, Config()).prepare()

    assert app.screen == "home"
    assert "Could not turn off animations and banners" in caplog.text


def test_prepare_reports_an_app_that_shows_nothing_it_knows():
    app = booking_app(screen="loading")
    app.launches_to = None

    booker = Booker(app, Config())
    booker.app_start_timeout = 1

    with pytest.raises(AppNotReadyError, match="check the app on MuMu 0") as raised:
        booker.prepare()

    assert failure_reason(str(raised.value)) == "App Vinhomes chưa mở được"


def test_select_date_switches_to_next_month(caplog):
    day_31 = "31, Thứ Bảy, 31 tháng 10, 2026"
    day_nov_1 = "1, Chủ Nhật, 1 tháng 11, 2026"
    app = FakeApp(
        screens={
            "october": [
                node("Tháng sau", (490, 180, 530, 220)),
                node(day_31, (381, 344, 455, 402)),
            ],
            "november": [
                node("Tháng trước", (450, 180, 490, 220)),
                node(day_nov_1, (35, 344, 109, 402)),
            ],
            "slots": [],
        },
        taps_to={("october", "Tháng sau"): "november", ("november", day_nov_1): "slots"},
        backs_to={},
        screen="october",
    )
    booker = Booker(app, Config())
    caplog.set_level(logging.DEBUG, logger="court_booker")

    booker.select_date(booker.snapshot(), date(2026, 11, 1))

    # October lists only its own days, so the month is switched without reading again.
    assert app.ops == ["dump", ("click", "Tháng sau"), "dump", ("click", day_nov_1), "dump"]
    assert f"Date 2026-11-01 not shown; first day listed: {day_31!r}" in caplog.text


def test_select_date_waits_for_a_day_of_the_month_shown():
    day_26 = "26, Thứ Hai, 26 tháng 10, 2026"
    day_27 = "27, Thứ Ba, 27 tháng 10, 2026"
    app = FakeApp(
        screens={
            "loading": [node(day_26, (11, 518, 85, 575))],
            "october": [node(day_26, (11, 518, 85, 575)), node(day_27, (85, 518, 159, 575))],
            "slots": [],
        },
        taps_to={("october", day_27): "slots"},
        backs_to={},
        screen="loading",
    )
    app.go([("loading", 0), ("october", 3)])
    booker = Booker(app, Config())

    booker.select_date(booker.snapshot(), date(2026, 10, 27))

    assert app.taps == [day_27]


def test_select_date_waits_for_a_sliding_day_to_stop():
    # As read on 2026-10-30: a day of the month switched to is not clickable while it slides.
    day_nov_1 = "1, Chủ Nhật, 1 tháng 11, 2026"
    prompt = node("Chọn ngày dự kiến sử dụng", (59, 694, 414, 722), clickable=False)
    app = FakeApp(
        screens={
            "sliding": [node(day_nov_1, (476, 287, 540, 344), clickable=False), prompt],
            "november": [node(day_nov_1, (455, 287, 529, 344)), prompt],
            "slots": [node(day_nov_1, (455, 287, 529, 344))],
        },
        taps_to={("november", day_nov_1): "slots"},
        backs_to={},
        screen="sliding",
    )
    app.go([("sliding", 0), ("november", 3)])
    booker = Booker(app, Config())

    shown = booker.select_date(booker.snapshot(), date(2026, 11, 1))

    assert app.taps == [day_nov_1]
    assert shown.find(booker.pick_date) is None


def test_select_date_taps_the_day_again_while_the_prompt_stays(caplog):
    day_27 = "27, Thứ Ba, 27 tháng 10, 2026"
    prompt = node("Chọn ngày dự kiến sử dụng", (59, 694, 414, 722), clickable=False)
    app = FakeApp(
        screens={
            "october": [node(day_27, (85, 518, 159, 575)), prompt],
            "slots": [node(day_27, (85, 518, 159, 575))],
        },
        taps_to={("october", day_27): "slots"},
        backs_to={},
        screen="october",
    )
    app.swallow[day_27] = 1
    booker = Booker(app, Config())
    caplog.set_level(logging.INFO, logger="court_booker")

    booker.select_date(booker.snapshot(), date(2026, 10, 27))

    assert app.taps == [day_27, day_27]
    assert "Date 2026-10-27 taken after 2 taps" in caplog.text


def test_select_date_gives_up_when_no_tap_is_taken():
    day_27 = "27, Thứ Ba, 27 tháng 10, 2026"
    prompt = node("Chọn ngày dự kiến sử dụng", (59, 694, 414, 722), clickable=False)
    app = FakeApp(
        screens={"october": [node(day_27, (85, 518, 159, 575)), prompt]},
        taps_to={},
        backs_to={},
        screen="october",
    )
    booker = Booker(app, Config(timeout=1))

    with pytest.raises(ElementNotFoundError, match=r"not taken after \d+ tap\(s\)"):
        booker.select_date(booker.snapshot(), date(2026, 10, 27))

    assert len(app.taps) >= 2


class OpeningBooker(Booker):
    """Booker whose screens are scripted: the slot opens on attempt ``opens_on``."""

    def __init__(self, opens_on, fully_booked=False):
        super().__init__(device=None, config=Config(open_retry_seconds=60))
        self.opens_on = opens_on
        self.fully_booked = fully_booked
        self.entries = 0
        self.backs = 0

    def tap_and_advance(self, screen, target, name, find_next, quiet=False):
        self.entries += 1
        return None, Screen([])

    def select_date(self, screen, target):
        if self.entries < self.opens_on:
            raise ElementNotFoundError(f"Date {target.isoformat()} is not bookable")
        return screen

    def select_slot(self, slot, screen=None):
        if self.fully_booked:
            raise SlotUnavailableError(f"Slot {slot} is fully booked")
        return Screen([])

    def return_to_utilities(self, screen=None):
        self.backs += 1
        return Screen([])


def fake_monotonic(monkeypatch, step):
    clock = iter(range(0, 100_000, step))
    monkeypatch.setattr(flow.time, "monotonic", lambda: next(clock))


def test_open_slot_reloads_until_open(monkeypatch):
    fake_monotonic(monkeypatch, step=1)
    booker = OpeningBooker(opens_on=3)

    booker.open_slot("18:00 - 19:00", date(2026, 10, 10))

    assert booker.entries == 3
    assert booker.backs == 3


def test_open_slot_gives_up_after_retry_window(monkeypatch):
    fake_monotonic(monkeypatch, step=20)
    booker = OpeningBooker(opens_on=1000)

    with pytest.raises(BookingNotOpenError, match="not open after 3 attempt"):
        booker.open_slot("18:00 - 19:00", date(2026, 10, 10))


def test_open_slot_does_not_retry_fully_booked(monkeypatch):
    fake_monotonic(monkeypatch, step=1)
    booker = OpeningBooker(opens_on=1, fully_booked=True)

    with pytest.raises(SlotUnavailableError):
        booker.open_slot("18:00 - 19:00", date(2026, 10, 10))
    assert booker.entries == 1


CLOSED_MESSAGE = (
    "Ban quản lý BQL Grand Park chỉ nhận đăng ký Sân Tennis từ 06:00 đến 21:00 mỗi ngày"
)
CLOSED_NOTICE = [  # 0.05 s after a tap on the utility at 05:59:59.244, 2026-10-19
    node("", (0, 0, 540, 1600)),
    node("Thông báo", (0, 33, 540, 1600), False),
    node(CLOSED_MESSAGE, (47, 758, 493, 817), False),
    node("Đóng", (47, 841, 493, 936)),
]


def early_app(notices, english=False):
    """Answer the first ``notices`` taps on the utility with the closed-hours notice."""
    app = booking_app()
    app.screens["closed"] = CLOSED_NOTICE
    app.backs_to["closed"] = "utilities"  # Back closed it on 2026-10-19
    if english:
        in_english(app)
    utility = ENGLISH["Sân Tennis"] if english else "Sân Tennis"
    click = app.click
    shown = [0]

    def click_early(x, y, label=""):
        if app.screen == "utilities":
            early = shown[0] < notices
            shown[0] += 1
            app.taps_to[("utilities", utility)] = "closed" if early else "calendar"
        click(x, y, label)

    app.click = click_early
    return app


def test_a_tap_before_the_opening_closes_the_notice_and_taps_again(caplog):
    caplog.set_level(logging.DEBUG, logger="court_booker.flow")
    app = early_app(notices=2)
    sink = MemorySink()
    booker = Booker(app, Config(), Reporter(sink))

    booker.book("11:00 - 12:00", TARGET)

    assert app.taps == ["Sân Tennis"] * 2 + FULL_ROUND
    assert app.calls == ["back"] * 2
    assert app.screen == "ticket"
    # Per notice: the tap, the notice, Back and the utilities list.
    assert booker.commands == 16 + 2 * 4
    assert sink.events[0].data == {"attempt": 3}
    logged = [(r.levelno, r.getMessage()) for r in caplog.records if "Not open yet" in r.message]
    message = f"Not open yet: {CLOSED_MESSAGE}; closing the notice and tapping again"
    assert logged == [(logging.INFO, message), (logging.DEBUG, message)]
    assert "Closing a notice" not in caplog.text  # expected here, so no warning
    # Only the first tap of the utility logs at info, then the calendar opening.
    taps = [r.levelno for r in caplog.records if r.getMessage() == "Tapped 'Sân Tennis'"]
    assert taps == [logging.INFO, logging.DEBUG, logging.DEBUG]
    assert "Calendar opened after 3 attempt(s)" in caplog.text


def test_a_notice_that_stays_fails_the_round_after_the_retry_window(monkeypatch):
    fake_monotonic(monkeypatch, step=5)
    app = early_app(notices=1_000_000)

    with pytest.raises(BookingNotOpenError, match=rf"attempt\(s\): {CLOSED_MESSAGE}$"):
        Booker(app, Config(open_retry_seconds=60)).book("11:00 - 12:00", TARGET)

    assert app.taps.count("Sân Tennis") > 1
    assert app.screen == "closed"


# A court list longer than the screen ------------------------------------------

BASKETBALL = [  # the order of the app's list, 2026-10-26
    "S10 - Sân bóng rổ nửa sân 03",
    "S10 - Sân tập bóng rổ 01",
    "S6 - Sân bóng rổ tập ném 01",
    "S6 - Sân bóng rổ tập ném 02",
    "S8 - Sân bóng rổ nửa sân",
    "S9 - Sân bóng rổ tập ném 01",
    "S9 - Sân bóng rổ tập ném 02",
]


def court_rows(top):
    """Return the basketball courts from ``top`` down, clipped to the screen as dumps are."""
    rows = []
    for index, name in enumerate(BASKETBALL):
        y = top + 133 * index
        if 0 <= y < HEIGHT:
            rows.append(node(name, (35, y, 505, min(y + 120, HEIGHT))))
    return rows


def basketball_app(court, top=796):
    """Return an app whose court list starts at ``top``: at 796 the seventh court shows only
    its top 6 px (y 1594-1600), as on the device; 232 px lower the service info has not
    loaded yet."""
    app = booking_app(courts=court_rows(top), shown=(details(court=court),))
    app.screens["details"][0] = node(court, (116, 975, 274, 1004), False)
    app.taps_to[("courts", court)] = app.taps_to.pop(("courts", "S10 - Sân tennis"))
    return app


def test_a_court_cut_off_by_the_bottom_edge_is_tapped_without_a_swipe():
    app = basketball_app(BASKETBALL[6])

    booker = Booker(app, Config(court=BASKETBALL[6]))
    booker.book("11:00 - 12:00", TARGET)

    assert app.swipes == 0
    assert app.labels[app.taps.index(BASKETBALL[6])] == BASKETBALL[6]  # the driver finds it
    assert app.screen == "ticket"
    assert booker.commands == 16


def test_a_court_below_the_screen_is_awaited_until_the_list_moves_up():
    app = basketball_app(BASKETBALL[6], top=796 + 232)  # before the service info loads
    assert BASKETBALL[6] not in [desc for desc, _, _ in app.screens["courts"]]
    app.screens["courts_loaded"] = [COURT_LIST, *court_rows(796)]
    app.taps_to[("courts_loaded", BASKETBALL[6])] = "details"
    app.taps_to[("calendar_selected", "Tiếp tục")] = ["courts", ("courts_loaded", 3)]

    Booker(app, Config(court=BASKETBALL[6])).book("11:00 - 12:00", TARGET)

    assert app.swipes == 0
    assert app.screen == "ticket"


# A utility with a single court ------------------------------------------------

PICKLEBALL = "S9 - Sân Pickleball"


def single_court_app(court=PICKLEBALL):
    """Return an app whose utility opens the details page of ``court`` after the calendar."""
    app = booking_app(shown=(details(court=court),))
    app.screens["details"][0] = node(court, (116, 975, 274, 1004), False)
    app.screens["details_loading"] = app.screens["details"][:2]  # "Tiếp tục" not enabled yet
    app.taps_to[("calendar_selected", "Tiếp tục")] = ["details_loading", ("details", 2)]
    app.backs_to["details"] = "calendar_selected"
    return app


def test_a_single_court_is_booked_from_the_details_page_the_calendar_opens(caplog):
    caplog.set_level(logging.INFO, logger="court_booker")
    app = single_court_app()
    sink = MemorySink()
    booker = Booker(app, Config(court=PICKLEBALL), Reporter(sink))

    booker.book("11:00 - 12:00", TARGET)

    assert app.taps == [tap for tap in FULL_ROUND if tap != "S10 - Sân tennis"]
    assert app.screen == "ticket"
    assert booker.commands == 15  # no court to tap; two reads of the page, one still loading
    assert "Confirmation page: 2026-10-11 11:00 - 12:00 on S9 - Sân Pickleball" in caplog.text
    assert f"The app opened its only court, {PICKLEBALL!r}" in caplog.text
    assert EventKind.COURT_SELECTED in sink.kinds


@pytest.mark.parametrize(
    "first",
    [
        [COURT_LIST],  # the heading read before its one court, 2026-10-26
        [COURT_LIST, node(PICKLEBALL, (35, 1024, 505, 1144))],
        [VENUE_LIST, VENUE],  # one venue, then one court
    ],
    ids=["heading", "list", "venue"],
)
def test_a_page_with_one_choice_may_pass_on_to_the_details_by_itself(first):
    app = single_court_app()
    app.screens["first"] = first
    app.taps_to[("calendar_selected", "Tiếp tục")] = ["first", ("details", 2)]

    booker = Booker(app, Config(court=PICKLEBALL))
    booker.book("11:00 - 12:00", TARGET)

    assert app.screen == "ticket"
    assert app.taps[-3:] == ["Tiếp tục", CHECKBOX, "Xác nhận"]


def test_a_single_court_other_than_the_config_fails_the_round():
    app = single_court_app(court="S5 - Sân tập bóng bàn 03")

    with pytest.raises(ElementNotFoundError, match="its only court, which is not 'S9 - Sân Pick"):
        Booker(app, Config(court=PICKLEBALL)).book("11:00 - 12:00", TARGET)

    assert "Tôi đã hiểu và đồng ý với " not in [desc for desc, _, _ in app.screens[app.screen]]
    assert app.taps[-1] == "Tiếp tục"  # the calendar's: nothing tapped on the details page


# The app in English -----------------------------------------------------------


@pytest.mark.parametrize("name", ["Vietnamese", "English"])
def test_prepare_finds_the_language_of_the_app_without_extra_commands(name, caplog):
    caplog.set_level(logging.INFO, logger="court_booker")
    app = booking_app(screen="loading", english=name == "English")
    booker = Booker(app, Config())

    booker.prepare()

    assert booker.language.name == name
    assert app.screen == "home"
    assert booker.commands == 2  # animations and banners off, one read of the home screen
    logged = [r.getMessage() for r in caplog.records if "language" in r.getMessage()]
    assert logged == [f"App language: {name}"]


def test_prepare_finds_english_on_the_utilities_list_and_goes_back_home():
    app = booking_app(screen="utilities", english=True)
    app.current = "com.vinhomes.resident"
    booker = Booker(app, Config(restart_app=False))

    booker.prepare()

    assert booker.language.name == "English"
    assert app.calls == ["back"]
    assert app.screen == "home"


def test_an_app_that_shows_nothing_known_names_the_labels_of_each_language():
    app = booking_app(screen="loading")
    app.launches_to = None

    booker = Booker(app, Config())
    booker.app_start_timeout = 1

    with pytest.raises(
        AppNotReadyError,
        match=r"did not show 'Tiện ích', 'Sân Tennis', 'Utilities' or 'Tennis' in 1 s; ",
    ):
        booker.prepare()


def test_the_sport_picks_the_tile_to_tap():
    app = booking_app()
    app.screens["utilities"] = [node("Sân cầu lông", (35, 300, 505, 360))]
    app.taps_to[("utilities", "Sân cầu lông")] = app.taps_to.pop(("utilities", "Sân Tennis"))
    booker = prepared(app, Config(sport="badminton"))

    booker.book("11:00 - 12:00", TARGET)

    assert app.taps == ["Sân cầu lông", *FULL_ROUND[1:]]
    assert booker.commands == 16


def test_an_app_in_english_taps_the_english_tile_of_the_sport():
    app = booking_app(english=True)
    app.screens["utilities"] = [node("Badminton", (35, 300, 505, 360))]
    app.taps_to[("utilities", "Badminton")] = app.taps_to.pop(("utilities", "Tennis"))
    booker = prepared(app, Config(sport="badminton"))

    booker.book("11:00 - 12:00", TARGET)

    assert app.taps == ["Badminton", *english(FULL_ROUND[1:])]
    assert booker.commands == 16


def test_an_app_in_english_books_a_round_in_16_commands(caplog):
    caplog.set_level(logging.INFO, logger="court_booker")
    app = booking_app(english=True, ticket=[*TICKET, PROCESSING])
    booker = prepared(app)

    booked = booker.book("11:00 - 12:00", TARGET)

    assert app.taps == english(FULL_ROUND)
    assert app.labels == [tap if isinstance(tap, str) else "" for tap in english(FULL_ROUND)]
    assert app.screen == "ticket"
    assert booker.commands == 16
    # The court and the booked time read the same in English.
    assert booked == Booked("2026-10-11", "11:00 - 12:00", "S10 - Sân tennis", "Processing")
    assert "Confirmation page: 2026-10-11 11:00 - 12:00 on S10 - Sân tennis" in caplog.text


def test_an_app_in_english_is_entered_from_its_home_screen():
    app = booking_app(screen="home", english=True)
    booker = prepared(app)

    booker.locate_entry()
    booker.locate_entry()
    app.ops.clear()
    booker.book("11:00 - 12:00", TARGET)

    assert app.taps[:2] == ["Utilities", "Tennis"]
    assert app.ops[0] == ("click", "Tennis")
    assert app.screen == "ticket"


@pytest.mark.parametrize(
    ("slot", "courts", "error"),
    [
        ("14:00 - 15:00", COURTS, "Slot 14:00 - 15:00 is fully booked"),
        ("11:00 - 12:00", [node("S10 - Sân tennis\nFull", COURTS[0][1])], "Court S10"),
    ],
)
def test_an_app_in_english_shows_full_slots_and_courts(slot, courts, error):
    booker = prepared(booking_app(english=True, courts=courts))

    with pytest.raises(SlotUnavailableError, match=error):
        booker.book(slot, TARGET)


@pytest.mark.parametrize(
    "after", [("confirm_ticked", "Xác nhận"), ("calendar_selected", "Tiếp tục")]
)
def test_the_english_quota_notice_fails_the_round_as_quota_full(after):
    app = refusing_app(english=True, notice=NOTICE, after=after)
    booker = prepared(app)

    with pytest.raises(
        QuotaFullError,
        match=r"^Booking quota used up: The apartment has reached the allowed utility registration",
    ):
        booker.book("11:00 - 12:00", TARGET)

    assert app.taps == english(FULL_ROUND[: FULL_ROUND.index(after[1]) + 1])


def test_an_english_notice_after_the_utility_tap_is_closed_and_the_utility_tapped_again():
    # The English message of the closed-hours notice is not known yet; its title is.
    app = early_app(notices=1, english=True)
    booker = prepared(app)

    booker.book("11:00 - 12:00", TARGET)

    assert app.taps == ["Tennis", *english(FULL_ROUND)]
    assert app.calls == ["back"]
    assert app.screen == "ticket"


def test_an_english_calendar_switches_month_by_the_day_it_shows():
    # Unlabelled, where the app shows them at 540x1600 (2026-10-25).
    prev_arrow, next_arrow = (403, 162, 469, 228), (469, 162, 535, 228)
    day_31 = "31, Saturday, October 31, 2026"
    app = FakeApp(
        screens={
            "home": [node("Utilities", (200, 1500, 340, 1580))],
            "november": [
                node("", prev_arrow),
                node("", next_arrow),
                node("1, Sunday, November 1, 2026", (35, 344, 109, 402)),
            ],
            "october": [node(day_31, (381, 344, 455, 402))],
            "slots": [],
        },
        taps_to={("november", prev_arrow): "october", ("october", day_31): "slots"},
        backs_to={},
        screen="november",
        launches_to="home",
    )
    booker = prepared(app)

    booker.select_date(booker.snapshot(), date(2026, 10, 31))

    # Back a month, as the day shown is in November; at the button's fallback position.
    assert app.taps == [prev_arrow, day_31]


def home_with(apartment):
    """Return a booking app whose home screen shows ``apartment``, as read on 2026-10-28."""
    app = booking_app(screen="loading")
    app.screens["home"] = [
        *app.screens["home"],
        node(f"{apartment}\nVinhomes Grand Park", (0, 443, 540, 556)),
        node("Thay đổi", (383, 466, 494, 532)),
    ]
    return app


@pytest.mark.parametrize(
    ("apartment", "subdivision"),
    [("BS0101.01", "bs"), ("S1.0101.01", "origami"), ("A1.0101", None)],
)
def test_prepare_tells_the_subdivision_by_the_apartment_code(apartment, subdivision):
    sink = MemorySink()
    plain = Booker(booking_app(screen="loading"), Config())
    plain.prepare()
    booker = Booker(home_with(apartment), Config(), Reporter(sink))

    booker.prepare()

    assert booker.account_subdivision == subdivision
    events = [e.data for e in sink.events if e.kind is EventKind.ACCOUNT_SUBDIVISION]
    assert events == ([] if subdivision is None else [{"subdivision": subdivision}])
    assert booker.commands == plain.commands  # read from the home screen read anyway


def test_the_apartment_code_is_not_logged(caplog):
    caplog.set_level(logging.INFO, logger="court_booker")

    Booker(home_with("BS0101.01"), Config()).prepare()

    assert "Account subdivision: BS" in caplog.text
    assert "BS0101" not in caplog.text


def test_a_court_of_another_subdivision_is_a_warning_only(caplog):
    booker = Booker(home_with("BS0101.01"), Config(court="S6 - Sân tennis"))

    booker.prepare()

    assert "Court S6 - Sân tennis is not in BS, the subdivision of the account" in caplog.text
    assert booker.account_subdivision == "bs"


def test_a_failed_guess_never_stops_the_run(caplog, monkeypatch):
    def broken(code):
        raise RuntimeError("broken")

    monkeypatch.setattr("court_booker.catalog.subdivision_of_apartment", broken)
    booker = Booker(home_with("BS0101.01"), Config())

    booker.prepare()

    assert booker.account_subdivision is None
    assert "Could not tell the account's subdivision" in caplog.text
