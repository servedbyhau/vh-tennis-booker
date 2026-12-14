"""Quota tests: what the history page's tickets leave of the quota; no device required."""

from datetime import date, datetime
from types import SimpleNamespace

import pytest

import court_booker.quota as quota
from court_booker.events import EventKind, MemorySink, Reporter
from court_booker.flow import Booker
from court_booker.quota import (
    AFTER,
    EVENING,
    Quota,
    count,
    first_booking_day,
    next_short,
    read_back,
    read_since,
)
from court_booker.screen import Node, Screen
from court_booker.tickets import Ticket

TENNIS = "Sân Tennis"
READ_AT = datetime(2026, 11, 24, 21, 5)
"""The evening read of 24/11."""


def ticket(code, play_date, status="Đã đăng ký", utility=TENNIS, created=None):
    return Ticket(code, utility, "S6 - Sân tennis", play_date, "18:00 - 19:00", status, created)


def card(code, play_date, created, status="Đã đăng ký", utility=TENNIS):
    """A card of the history page, as the app labels it."""
    year, month, day = play_date.split("-")
    made_year, made_month, made_day = created.split("-")
    label = "\n".join(
        (
            utility,
            f"Mã đặt: {code.rjust(7, '0')}",  # codes have seven digits
            "Vị trí: S6 - Sân tennis",
            f"Thời gian: {day}/{month}/{year} 18:00 - 19:00",
            "Trạng thái:",
            status,
            f"Thời gian tạo: {made_day}/{made_month}/{made_year} - 06:00",
        )
    )
    return Node(label, (20, 0, 520, 300), True)


def page(*cards):
    root = Node("", (0, 0, 540, 1600), False)
    tops = [200 + 320 * i for i in range(len(cards))]
    placed = [Node(c.desc, (20, top, 520, top + 300), True) for c, top in zip(cards, tops)]
    return Screen([root, *placed])


def test_every_ticket_counts_but_a_cancelled_one():
    tickets = [
        ticket("1", "2026-11-26"),
        ticket("2", "2026-11-20", "Đã sử dụng"),
        ticket("3", "2026-11-19", "Không sử dụng"),  # unused counts
        ticket("4", "2026-11-18", "Đã huỷ"),  # cancelled, by hand or for rain
        ticket("5", "2026-11-17", "Đã hủy"),
        ticket("6", "2026-11-16", "Đang xử lý"),
        ticket("7", "2026-11-15", "Sân đã được đặt"),  # words not known here count
    ]

    found = count(tickets, TENNIS, date(2026, 11, 26), READ_AT)

    assert (found.used, found.day_used) == (5, 1)


def test_only_the_utility_and_month_of_play_count():
    tickets = [
        ticket("1", "2026-11-26", utility="Sân Pickleball"),
        ticket("2", "2026-12-01"),  # booked in November, played in December
        ticket("3", "2026-10-31"),
        ticket("4", "2026-11-02", utility="sân tennis"),
    ]

    found = count(tickets, TENNIS, date(2026, 11, 26), READ_AT)

    assert found == Quota(TENNIS, "2026-11", 1, "2026-11-26", 0, 1)


@pytest.mark.parametrize(
    ("status", "read_at", "settled"),
    [
        ("Đã sử dụng", datetime(2026, 11, 23, 17, 59), False),  # before the rain's cancels
        ("Đã sử dụng", datetime(2026, 11, 23, 18, 0), True),
        ("Không sử dụng", datetime(2026, 11, 23, 21, 5), True),
        ("Không sử dụng", datetime(2026, 11, 22, 21, 5), False),  # the evening of the day
        ("Đã đăng ký", datetime(2026, 11, 30, 21, 5), False),  # not played: may be cancelled
        ("Đang xử lý", datetime(2026, 11, 30, 21, 5), False),
        ("Sân đã được đặt", datetime(2026, 11, 30, 21, 5), False),  # words not known here
    ],
)
def test_a_played_ticket_is_settled_from_the_evening_after(status, read_at, settled):
    assert quota.settled(ticket("1", "2026-11-22", status), read_at) is settled


def test_the_tickets_that_may_still_be_cancelled_are_pending():
    tickets = [
        ticket("1", "2026-11-26"),  # to play
        ticket("2", "2026-11-24", "Đã sử dụng"),  # played today
        ticket("3", "2026-11-23", "Đã sử dụng"),  # played yesterday: the rain's cancels came
        ticket("4", "2026-11-20", "Không sử dụng"),
        ticket("5", "2026-11-23", "Đã huỷ"),  # not counted at all
        ticket("6", "2026-12-01"),  # of December
    ]

    found = count(tickets, TENNIS, date(2026, 11, 26), READ_AT)

    assert (found.used, found.pending) == (4, 2)


@pytest.mark.parametrize(
    ("used", "pending", "lock"),
    [(7, 2, None), (8, 2, quota.HELD), (8, None, quota.HELD), (8, 0, quota.USED_UP)],
)
def test_a_month_with_every_booking_used_is_locked(used, pending, lock):
    reading = {"used": used, "month_limit": 8, "pending": pending}

    assert quota.lock_of(reading) == lock


def test_the_lock_is_the_sport_s_in_the_month():
    readings = [
        {
            "utility": "Sân Tennis",
            "sport": "tennis",
            "month": "2026-11",
            "used": 8,
            "month_limit": 8,
            "pending": 0,
        },
        {
            "utility": "Sân Pickleball",
            "sport": None,
            "month": "2026-11",
            "used": 8,
            "month_limit": 8,
            "pending": 1,
        },
        {
            "utility": "Sân Tennis",
            "sport": "tennis",
            "month": "2026-12",
            "used": 3,
            "month_limit": 8,
            "pending": 3,
        },
    ]

    assert quota.sport_lock(readings, "2026-11", "tennis") == quota.USED_UP
    assert quota.sport_lock(readings, "2026-11", "pickleball") == quota.HELD  # by its name
    assert quota.sport_lock(readings, "2026-12", "tennis") is None
    assert quota.sport_lock(readings, "2027-01", "tennis") is None  # not read


@pytest.mark.parametrize(
    ("used", "day_used", "left"),
    [(0, 0, 2), (7, 0, 1), (8, 0, 0), (3, 1, 1), (3, 2, 0), (9, 0, 0)],
)
def test_what_is_left_is_the_smaller_of_the_month_and_the_day(used, day_used, left):
    assert Quota(TENNIS, "2026-11", used, "2026-11-26", day_used, 0).left == left


def test_a_month_begins_two_days_before_its_first():
    assert first_booking_day(date(2026, 12, 1)) == date(2026, 11, 29)
    assert first_booking_day(date(2026, 11, 26)) == date(2026, 10, 30)


def test_a_read_goes_back_to_the_tickets_still_to_play():
    assert read_since(date(2026, 11, 26)) == date(2026, 10, 30)  # the month's first bookings
    # Read in the evening of 29/11 for 02/12: the tickets of 29/11 and 30/11 too.
    assert read_since(date(2026, 12, 2)) == date(2026, 11, 27)


def test_the_event_tells_what_is_left():
    found = Quota(TENNIS, "2026-11", 7, "2026-11-26", 0, 3)

    assert found.event_data(EVENING) == {
        "moment": "evening",
        "utility": TENNIS,
        "month": "2026-11",
        "used": 7,
        "month_limit": 8,
        "play_date": "2026-11-26",
        "day_used": 0,
        "day_limit": 2,
        "left": 1,
        "pending": 3,
    }
    assert quota.describe(found) == (
        "Quota of Sân Tennis: 7/8 used in 2026-11 (3 may still be cancelled), 0/2 on"
        " 2026-11-26, 1 slot(s) left"
    )


class FakeHistory:
    """The history page as pages of cards: each swipe shows the next; past the last, the last."""

    def __init__(self, pages, deadline=float("inf")):
        self.pages = pages
        self.shown = 0
        self.swipes = 0
        self.deadline = deadline
        self.labels = SimpleNamespace(utility=TENNIS)
        self.config = SimpleNamespace(sport="tennis")

    def open_history(self):
        self.shown = 0
        return self.pages[0]

    def snapshot(self):
        return self.pages[min(self.shown, len(self.pages) - 1)]

    def scroll_page(self, screen):
        self.swipes += 1
        self.shown += 1


def read(history, since=date(2026, 10, 30)):
    return read_back(history, history, since, clock=lambda: 0.0, sleep=lambda seconds: None)


def test_the_page_is_read_down_to_a_ticket_booked_before_the_month():
    history = FakeHistory(
        [
            page(card("9", "2026-11-25", "2026-11-23"), card("8", "2026-11-24", "2026-11-22")),
            page(card("8", "2026-11-24", "2026-11-22"), card("7", "2026-11-01", "2026-10-30")),
            page(card("6", "2026-10-31", "2026-10-29")),  # October: the reading stops here
            page(card("5", "2026-10-28", "2026-10-26")),
        ]
    )

    found = read(history)

    assert [t.code.lstrip("0") for t in found] == ["9", "8", "7", "6"]
    assert history.swipes == 2


def test_a_short_history_is_read_to_its_end():
    history = FakeHistory([page(card("9", "2026-11-25", "2026-11-23"))])

    found = read(history)

    assert [t.code.lstrip("0") for t in found] == ["9"]
    assert history.swipes == 2  # one more swipe once one brought nothing new


def test_a_page_read_too_late_tells_nothing():
    pages = [page(card(str(n), "2026-11-25", "2026-11-23")) for n in range(1, 41)]
    history = FakeHistory(pages, deadline=0.0)

    assert read(history) is None


def test_a_page_that_never_ends_tells_nothing():
    pages = [page(card(str(n), "2026-11-25", "2026-11-23")) for n in range(1, quota._PAGES + 10)]

    assert read(FakeHistory(pages)) is None


def screen_of(*placed, clickable=True):
    """A screen of the history page: each card at its top, 359 high as the app draws them."""
    root = Node("", (0, 0, 540, 1600), True)
    nodes = [Node(c.desc, (23, top, 517, top + 359), clickable) for c, top in placed]
    return Screen([root, *nodes])


class SwipedHistory(FakeHistory):
    """The history page read several times after each swipe: the list moves on for a moment."""

    def __init__(self, first, swipes):
        super().__init__([first])
        self.reads = [[first], *swipes]
        self.read = 0

    def open_history(self):
        self.shown = self.read = 0
        return self.reads[0][0]

    def snapshot(self):
        shown = self.reads[min(self.shown, len(self.reads) - 1)]
        self.read += 1
        return shown[min(self.read - 1, len(shown) - 1)]

    def scroll_page(self, screen):
        super().scroll_page(screen)
        self.read = 0


def test_cards_read_while_the_list_still_moves_count():
    """The read of 2026-12-02 21:07 on MuMu 1 (made-up codes): a card was seen only mid-swipe."""
    nine, eight = card("9", "2026-12-04", "2026-12-02"), card("8", "2026-12-04", "2026-12-02")
    seven = card("7", "2026-12-03", "2026-12-01", "Đã huỷ")
    six = card("6", "2026-12-03", "2026-12-01", "Đã huỷ")
    five = card("5", "2026-12-02", "2026-11-30", "Đã sử dụng")  # the card lost
    four = card("4", "2026-12-02", "2026-11-30", "Đã sử dụng")
    three = card("3", "2026-12-01", "2026-11-29", "Đã sử dụng")
    two = card("2", "2026-12-01", "2026-11-29", "Đã sử dụng")
    one = card("1", "2026-11-30", "2026-11-28", "Đã huỷ")  # booked before the read's day
    first = screen_of((nine, 132), (eight, 513), (seven, 894), (six, 1275))
    moving = screen_of(
        (six, 110), (five, 231), (four, 612), (three, 993), (two, 1374), clickable=False
    )
    slowing = screen_of((five, 126), (four, 507), (three, 887), (two, 1268), clickable=False)
    last = screen_of((four, 110), (three, 457), (two, 838), (one, 1219))
    history = SwipedHistory(first, [[moving, slowing], [last]])

    found = read(history, since=date(2026, 11, 29))

    assert [t.code.lstrip("0") for t in found] == ["9", "8", "7", "6", "5", "4", "3", "2", "1"]
    assert quota.count(found, TENNIS, date(2026, 12, 5), READ_AT).used == 6


def test_a_page_is_settled_once_two_reads_place_its_cards_alike():
    a, b = card("2", "2026-12-01", "2026-11-29"), card("1", "2026-11-30", "2026-11-28")
    reads = [
        screen_of((a, 300), clickable=False),
        screen_of((a, 200), (b, 600), clickable=False),
        screen_of((a, 150), (b, 550), clickable=False),
        screen_of((a, 150), (b, 550)),
    ]
    history = SwipedHistory(reads[0], [reads])
    history.scroll_page(reads[0])

    settled = quota.settled_page(history, clock=lambda: 0.0, sleep=lambda seconds: None)

    assert settled is reads[3]


def test_the_quota_read_is_reported(monkeypatch):
    history = FakeHistory(
        [
            page(
                card("9", "2026-11-26", "2026-11-24"),
                card("8", "2026-11-20", "2026-11-18", "Đã huỷ"),
                card("7", "2026-10-29", "2026-10-27"),
            )
        ]
    )
    monkeypatch.setattr(quota, "TicketReader", lambda booker, folder, deadline: history)
    monkeypatch.setattr(quota, "read_back", lambda booker, reader, since: read(reader, since))
    sink = MemorySink()

    found = quota.read_quota(history, date(2026, 11, 26), AFTER, Reporter(sink))

    assert found == Quota(TENNIS, "2026-11", 1, "2026-11-26", 1, 1)
    (event,) = sink.events
    assert event.kind is EventKind.QUOTA_READ
    assert (event.data["moment"], event.data["left"]) == ("after", 1)


def test_every_utility_played_that_month_is_read_at_once(monkeypatch):
    history = FakeHistory(
        [
            page(
                card("9", "2026-11-26", "2026-11-24", utility="Sân Pickleball"),
                card("8", "2026-11-25", "2026-11-23"),
                card("7", "2026-11-20", "2026-11-18", "Đã huỷ", utility="Sân cầu lông"),
                card("6", "2026-10-29", "2026-10-27", utility="Sân bóng rổ"),  # another month
            )
        ]
    )
    opened = []

    def reader(booker, folder, deadline):
        opened.append(deadline)
        return history

    monkeypatch.setattr(quota, "TicketReader", reader)
    monkeypatch.setattr(quota, "read_back", lambda booker, reader, since: read(reader, since))
    sink = MemorySink()

    found = quota.read_quotas(
        history, date(2026, 11, 26), quota.ASKED, Reporter(sink), account_id="acc-1"
    )

    assert len(opened) == 1  # one read of the page for all of them
    assert [(q.utility, q.used) for q in found] == [
        (TENNIS, 1),  # the machine's own first, then as they come
        ("Sân Pickleball", 1),
        ("Sân cầu lông", 0),  # cancelled: none used, still told
    ]
    assert [(e.data["sport"], e.data["moment"], e.data["account_id"]) for e in sink.events] == [
        ("tennis", "asked", "acc-1"),
        ("pickleball", "asked", "acc-1"),
        ("badminton", "asked", "acc-1"),
    ]


def test_the_cards_read_go_to_the_history(monkeypatch):
    history = FakeHistory([page(card("9", "2026-11-26", "2026-11-24", "Đã huỷ"))])
    monkeypatch.setattr(quota, "TicketReader", lambda booker, folder, deadline: history)
    monkeypatch.setattr(quota, "read_back", lambda booker, reader, since: read(reader, since))
    seen = []

    quota.read_quota(history, date(2026, 11, 26), AFTER, Reporter(), seen=seen.append)
    quota.read_quotas(history, date(2026, 11, 26), quota.ASKED, Reporter(), seen=seen.append)

    assert [[(t.code, t.status) for t in cards] for cards in seen] == [
        [("0000009", "cancelled")],
        [("0000009", "cancelled")],
    ]


def test_a_read_whose_cards_are_not_recorded_tells_nothing(monkeypatch):
    history = FakeHistory([page(card("9", "2026-11-26", "2026-11-24"))])
    monkeypatch.setattr(quota, "TicketReader", lambda booker, folder, deadline: history)
    monkeypatch.setattr(quota, "read_back", lambda booker, reader, since: read(reader, since))

    def broken(tickets):
        raise OSError("disk full")

    sink = MemorySink()
    found = quota.read_quota(history, date(2026, 11, 26), AFTER, Reporter(sink), seen=broken)

    assert found is None  # read again, rather than the tickets list left behind
    assert sink.events == []


def test_a_page_not_read_far_enough_tells_no_utility(monkeypatch):
    history = FakeHistory([page(card("9", "2026-11-26", "2026-11-24"))])
    monkeypatch.setattr(quota, "TicketReader", lambda booker, folder, deadline: history)
    monkeypatch.setattr(quota, "read_back", lambda booker, reader, since: None)
    sink = MemorySink()

    assert quota.read_quotas(history, date(2026, 11, 26), quota.ASKED, Reporter(sink)) is None
    assert sink.events == []


@pytest.mark.parametrize(
    ("utility", "sport"),
    [("Sân cầu lông", "badminton"), ("Sân Pickleball", "pickleball"), ("Badminton", "badminton")],
)
def test_a_utility_names_its_sport(utility, sport):
    assert quota.sport_of(utility) == sport


def test_an_unknown_utility_names_no_sport():
    assert quota.sport_of("VinWonders") is None


def test_a_page_swipe_is_one_command():
    swipes = []
    device = SimpleNamespace(swipe=lambda *args: swipes.append(args))
    booker = SimpleNamespace(device=device, commands=0)

    Booker.scroll_page(booker, Screen([Node("", (0, 0, 540, 1600), False)]))

    assert booker.commands == 1
    ((x1, y1, x2, y2, _),) = swipes
    assert (x1, x2) == (270, 270) and y1 > y2


@pytest.mark.parametrize(
    ("used", "play_date", "slots", "short"),
    [
        (7, "2026-11-25", 2, 1),
        (8, "2026-11-25", 1, 0),
        (6, "2026-11-25", 2, None),  # two left: enough
        (8, "2026-11-30", 2, None),  # the next run books for December
    ],
)
def test_the_next_run_is_short_only_in_the_same_month(used, play_date, slots, short):
    assert next_short(Quota(TENNIS, "2026-11", used, play_date, 2, 0), slots) == short


def test_a_court_card_that_cannot_be_read_stops_the_read(caplog):
    broken = card("8", "2026-11-24", "2026-11-22")
    broken = Node(
        broken.desc.replace("Thời gian: 24/11/2026", "Thời gian: 24.11.2026"), broken.box, True
    )
    history = FakeHistory([page(card("9", "2026-11-25", "2026-11-23"), broken)])

    assert read(history) is None
    assert "A card of the history page could not be read" in caplog.text


def test_another_utility_s_card_is_not_a_court_s():
    park = Node("VinWonders\nMã đặt: 7654321\nVé vào cổng", (20, 0, 520, 300), True)
    history = FakeHistory([page(card("9", "2026-11-25", "2026-11-23"), park)])

    assert [ticket.code for ticket in read(history)] == ["0000009"]


def known_read(monkeypatch, expected, *cards_shown):
    history = FakeHistory([page(*cards_shown)])
    monkeypatch.setattr(quota, "TicketReader", lambda booker, folder, deadline: history)
    monkeypatch.setattr(quota, "read_back", lambda booker, reader, since: read(reader, since))
    sink = MemorySink()
    found = quota.read_quota(
        history, date(2026, 11, 26), AFTER, Reporter(sink), expected=lambda since: expected
    )
    return found, sink.events


def test_a_read_without_a_ticket_known_of_the_account_tells_nothing(monkeypatch, caplog):
    found, events = known_read(
        monkeypatch, ["0000009", "0000005"], card("9", "2026-11-26", "2026-11-24")
    )

    assert (found, events) == (None, [])
    assert "did not show ticket(s) 0000005: read again" in caplog.text


def test_a_read_with_every_ticket_known_tells_the_quota(monkeypatch, caplog):
    found, events = known_read(
        monkeypatch,
        ["0000009"],
        card("9", "2026-11-26", "2026-11-24", status="Đang sử dụng"),
    )

    assert found is not None and len(events) == 1
    assert "Ticket 0000009 has a status not known here: 'Đang sử dụng'" in caplog.text


def test_known_tickets_that_cannot_be_read_hold_nothing_up(monkeypatch, caplog):
    def broken(since):
        raise OSError("locked")

    history = FakeHistory([page(card("9", "2026-11-26", "2026-11-24"))])
    monkeypatch.setattr(quota, "TicketReader", lambda booker, folder, deadline: history)
    monkeypatch.setattr(quota, "read_back", lambda booker, reader, since: read(reader, since))

    found = quota.read_quota(history, date(2026, 11, 26), AFTER, Reporter(), expected=broken)

    assert found is not None
    assert "The tickets known of the account were not read" in caplog.text
