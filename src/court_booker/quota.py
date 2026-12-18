"""What is left of the account's booking quota, read from the app's history page.

The app takes :data:`MONTH_LIMIT` bookings of a utility a month and :data:`DAY_LIMIT` a day,
counted by the day of play. Every ticket counts but one cancelled ("Đã huỷ"), whoever
cancelled it: the resident, or the management the morning after a rainy day (proven from 486
tickets on 2026-11-23, ``docs/field-notes.md``). The bookings the app made are not counted
here, as residents book and cancel by hand too: the history page is the one truth.

Read after a run's tickets, and every evening at 21:05 on each machine (``court-booker
evening``): no booking can be made from 21:00 to 06:00, so what the evening reads, the day's
cancels included, is what the app checks at the next opening. Reading only reports: it never
changes what a run books (the app's own quota notice stops the rounds), and a failure only
logs. The cards it reads go to the history too (``seen``), so a ticket cancelled in the app
shows cancelled in the tickets list.

A month used up is not used up for good while a ticket of it may still be cancelled: one not
played yet, or played but not read since the management's cancels for rain the morning after
(:func:`settled`). Each read counts those as ``pending``; a month with all its bookings used is
locked (:func:`lock_of`): :data:`HELD` while some are pending, :data:`USED_UP` for good once
none are.

A read counts only when it is whole (:func:`checked`): the page read to its end or past the
month's first bookings, every court card on it read, each ticket known of the account seen
again, and the cards recorded. Else it reports nothing, so it is read again, and the last whole
read stands meanwhile.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from datetime import time as day_time
from pathlib import Path
from typing import Any, Callable

from court_booker.app_language import ENGLISH_SPORTS
from court_booker.config import DAYS_AHEAD, SPORTS
from court_booker.events import EventKind, Reporter
from court_booker.flow import Booker
from court_booker.screen import Screen
from court_booker.tickets import (
    CANCELLED,
    OTHER,
    UNUSED,
    USED,
    Ticket,
    TicketReader,
    cards,
    unreadable_cards,
)

logger = logging.getLogger(__name__)

Seen = Callable[[Sequence[Ticket]], None]
"""What records the cards a read saw (:meth:`court_booker.history.History.seen_on`)."""
Expected = Callable[[date], Collection[str]]
"""What gives the codes of the account's tickets booked from a day on, that a read back to that
day must show (:meth:`court_booker.history.History.known_codes`)."""

MONTH_LIMIT = 8
DAY_LIMIT = 2
"""The app's quota of one utility, per month and per day of play."""
QUOTA_SECONDS = 150.0
"""How long a read may take; a month took 5-9 s on each of three machines (2026-11-23), and
one may hold some 70 cards, most of them cancelled (66 in a month, ``docs/field-notes.md``)."""
AFTER = "after"
"""Read after the run's tickets (:func:`court_booker.cli.read_tickets`)."""
CANCEL = "cancel"
"""Read once a ticket was cancelled (:mod:`court_booker.cancel`)."""
ASKED = "asked"
"""Read when the user asked for it (:mod:`court_booker.quota_command`)."""
EVENING = "evening"
"""Read by the evening task, once the app takes no more bookings that day."""
HELD = "held"
"""A month with all its bookings used while one of them may still be cancelled: it may open."""
USED_UP = "used_up"
"""A month with all its bookings used and none that can still be cancelled: it stays so."""
SETTLED_FROM = day_time(18, 0)
"""A ticket played on a day is settled when read from this time of the next day on: the
management cancels a rainy day's tickets the morning after, at 08:52 and 10:51 on the two days
seen (``docs/field-notes.md``), and the evening task reads at 21:05."""

_PAGES = 80
"""Swipes at most, about three cards each: room for a month of some 70 cards and the days
before it (:func:`read_since`)."""
_SETTLE = 0.25
_SETTLE_TIMEOUT = 3.0
"""The page is read every :data:`_SETTLE` s until two reads place its cards alike."""
_LOAD_WAIT = 1.5
"""Pause before reading once more a page that a swipe brought nothing new on: the list loads
as it is scrolled."""
_ENDED_AFTER = 2
"""Swipes in a row that bring no card, for the list to count as ended."""


@dataclass(frozen=True)
class Quota:
    """What an account used of a utility's quota, as its history page showed it."""

    utility: str
    month: str
    """``YYYY-MM``, the month of play."""
    used: int
    """Tickets of the month, all but cancelled ones."""
    play_date: str
    """ISO date of the day the run books for."""
    day_used: int
    """Tickets of that day, all but cancelled ones."""
    pending: int
    """Tickets of the month counted in ``used`` that may still be cancelled (:func:`settled`)."""

    @property
    def left(self) -> int:
        """Return the slots the app still takes on the day of play."""
        return max(0, min(MONTH_LIMIT - self.used, DAY_LIMIT - self.day_used))

    def event_data(self, moment: str) -> dict[str, Any]:
        """Return the fields of a :attr:`~EventKind.QUOTA_READ` event."""
        return {
            "moment": moment,
            "utility": self.utility,
            "month": self.month,
            "used": self.used,
            "month_limit": MONTH_LIMIT,
            "play_date": self.play_date,
            "day_used": self.day_used,
            "day_limit": DAY_LIMIT,
            "left": self.left,
            "pending": self.pending,
        }


def sport_of(utility: str) -> str | None:
    """Return the sport whose tile is ``utility``, in either language; ``None`` if none."""
    for names in (SPORTS, ENGLISH_SPORTS):
        for sport, name in names.items():
            if name.casefold() == utility.casefold():
                return sport
    return None


def counted(ticket: Ticket, utility: str) -> bool:
    """Return whether ``ticket`` takes a booking of ``utility``'s quota."""
    return ticket.status != CANCELLED and ticket.utility.casefold() == utility.casefold()


def settled(ticket: Ticket, now: datetime) -> bool:
    """Return whether ``ticket``, read at ``now``, can no longer be cancelled.

    It is played (used or unused) and read from :data:`SETTLED_FROM` of the day after its day
    of play on. Any other status, one not known here too, may still change.
    """
    if ticket.status not in (USED, UNUSED):
        return False
    played = date.fromisoformat(ticket.play_date)
    return now >= datetime.combine(played + timedelta(days=1), SETTLED_FROM)


def lock_of(reading: Mapping[str, Any]) -> str | None:
    """Return how a quota read locks its month (``history_read.quota_readings``).

    ``None`` while bookings are left, :data:`HELD` while one counted may still be cancelled, or
    when that is not known (read before ``pending`` was recorded), :data:`USED_UP` once none can.
    """
    if reading["used"] < reading["month_limit"]:
        return None
    return USED_UP if reading.get("pending") == 0 else HELD


def sport_lock(readings: Sequence[Mapping[str, Any]], month: str, sport: str) -> str | None:
    """Return how the read of ``sport`` in ``month`` among ``readings`` locks it; ``None``
    when it has bookings left or was not read. A read that did not keep its sport goes by its
    utility's name."""
    for reading in readings:
        read_sport = reading.get("sport") or sport_of(reading["utility"])
        if reading["month"] == month and read_sport == sport:
            return lock_of(reading)
    return None


def count(tickets: Sequence[Ticket], utility: str, play_date: date, now: datetime) -> Quota:
    """Return what ``tickets``, read at ``now``, use of ``utility``'s quota for ``play_date``."""
    month = play_date.isoformat()[:7]
    day = play_date.isoformat()
    mine = [ticket for ticket in tickets if counted(ticket, utility)]
    of_month = [ticket for ticket in mine if ticket.play_date[:7] == month]
    return Quota(
        utility=utility,
        month=month,
        used=len(of_month),
        play_date=day,
        day_used=sum(ticket.play_date == day for ticket in mine),
        pending=sum(not settled(ticket, now) for ticket in of_month),
    )


def next_short(quota: Quota, slots: int) -> int | None:
    """Return what the run a day later has left, if fewer than the ``slots`` it books.

    For ``quota`` read after the tickets: nothing can be booked yet for the next day of play,
    so only the month counts; ``None`` also when that day is in another month, whose quota
    is whole.
    """
    following = date.fromisoformat(quota.play_date) + timedelta(days=1)
    if following.isoformat()[:7] != quota.month:
        return None
    left = max(0, MONTH_LIMIT - quota.used)
    return left if left < slots else None


def first_booking_day(play_date: date) -> date:
    """Return the first day a ticket of ``play_date``'s month can have been booked on."""
    return play_date.replace(day=1) - timedelta(days=DAYS_AHEAD)


def read_since(play_date: date) -> date:
    """Return the booking day a read for ``play_date`` goes back to.

    The first of the month's (:func:`first_booking_day`), or older while the tickets still to
    play began in the month before: a read is for the next run's day of play, at most
    ``DAYS_AHEAD + 1`` days ahead, and today's tickets were booked ``DAYS_AHEAD`` days before,
    so their status is read too.
    """
    return min(first_booking_day(play_date), play_date - timedelta(days=2 * DAYS_AHEAD + 1))


def read_back(
    booker: Booker,
    reader: TicketReader,
    since: date,
    clock: Callable[[], float] = time.monotonic,
    sleep: Callable[[float], None] = time.sleep,
) -> list[Ticket] | None:
    """Return the tickets the history page lists down to those booked before ``since``.

    The page lists them in the order they were booked, newest first, and loads more as it is
    scrolled. Its cards are read whether or not they are clickable (:func:`settled_page`).
    It is read to its first card booked before ``since``, or to its end: a swipe
    that brought no card, then one more. ``None`` if neither came within the swipes and the
    time of ``reader``, since tickets left unread would show more of the quota left than there
    is, and when a court's card could not be read (:func:`~court_booker.tickets.unreadable_cards`).
    """
    oldest = since.isoformat()
    found: dict[str, Ticket] = {}
    screen = reader.open_history()
    idle = 0
    for _ in range(_PAGES + 1):
        unread = unreadable_cards(screen)
        if unread:
            logger.warning("A card of the history page could not be read: %r", unread[0])
            return None
        listed = [ticket for ticket, _ in cards(screen, moving=True)]
        new = [ticket for ticket in listed if ticket.code not in found]
        found.update((ticket.code, ticket) for ticket in listed)
        if any(t.created_at is not None and t.created_at[:10] < oldest for t in listed):
            return list(found.values())
        idle = 0 if new else idle + 1
        if idle >= _ENDED_AFTER:
            return list(found.values())
        if clock() >= reader.deadline:
            break
        if idle:
            sleep(_LOAD_WAIT)
        booker.scroll_page(screen)
        screen = settled_page(booker, clock, sleep)
    logger.warning("The history page was not read back to %s", oldest)
    return None


def settled_page(
    booker: Booker, clock: Callable[[], float], sleep: Callable[[float], None]
) -> Screen:
    """Read the page until two reads place its cards alike: a swipe goes on for a moment.

    Every card counts, clickable or not, as the app marks them not clickable while they move:
    two reads without a clickable card would otherwise agree mid-swipe.
    """
    until = clock() + _SETTLE_TIMEOUT
    before = None
    while True:
        sleep(_SETTLE)
        screen = booker.snapshot()
        places = [(ticket.code, node.box) for ticket, node in cards(screen, moving=True)]
        if places == before or clock() >= until:
            return screen
        before = places


def record(seen: Seen | None, tickets: Sequence[Ticket]) -> bool:
    """Give ``seen`` the cards a read saw; return whether they were recorded (without a
    history, nothing is to be). A read whose cards were not recorded is not whole: it is done
    again rather than leave the tickets list behind the quota."""
    if seen is None:
        return True
    try:
        seen(tickets)
    except Exception:
        logger.warning("Tickets read with the quota not recorded", exc_info=True)
        return False
    return True


def checked(tickets: Sequence[Ticket], expected: Collection[str], seen: Seen | None) -> bool:
    """Return whether a read of ``tickets`` is whole, and record them.

    Each code in ``expected`` (the tickets known of the account, booked within the read) must
    be among them: a ticket stays on the history page, cancelled or not, so one missing means
    the page was read short. A status not known here is told, to be learned.
    """
    missing = sorted(set(expected) - {ticket.code for ticket in tickets})
    if missing:
        logger.warning("The history page did not show ticket(s) %s: read again", ", ".join(missing))
        return False
    for ticket in tickets:
        if ticket.status == OTHER:
            logger.warning(
                "Ticket %s has a status not known here: %r", ticket.code, ticket.status_text
            )
    return record(seen, tickets)


def read_quotas(
    booker: Booker,
    play_date: date,
    moment: str,
    report: Reporter,
    account_id: str | None = None,
    seen: Seen | None = None,
    expected: Expected | None = None,
) -> list[Quota] | None:
    """Read the quota for ``play_date`` of every utility the account plays, in one read.

    That is the config's utility and each other one with a ticket in that month of play; each
    is reported as :func:`read_quota` does, and the cards go to ``seen``. ``None`` when the
    read is not whole (:func:`checked`, with the codes ``expected`` gives for the day the read
    goes back to).
    """
    reader = TicketReader(booker, Path(), time.monotonic() + QUOTA_SECONDS)
    since = read_since(play_date)
    tickets = read_back(booker, reader, since)
    if tickets is None or not checked(tickets, known(expected, since), seen):
        return None
    now = datetime.now()
    month = play_date.isoformat()[:7]
    utilities = [booker.labels.utility]
    for ticket in tickets:
        names = {utility.casefold() for utility in utilities}
        if ticket.play_date[:7] == month and ticket.utility.casefold() not in names:
            utilities.append(ticket.utility)
    found = []
    for utility in utilities:
        quota = count(tickets, utility, play_date, now)
        logger.info("%s", describe(quota))
        data = quota.event_data(moment)
        if account_id is not None:
            data["account_id"] = account_id
        own = utility == booker.labels.utility
        sport = booker.config.sport if own else sport_of(utility)
        report(EventKind.QUOTA_READ, **data, sport=sport)
        found.append(quota)
    return found


def known(expected: Expected | None, since: date) -> Collection[str]:
    """Return the codes ``expected`` gives from ``since`` on; none when they cannot be read, as
    a read is not held up by the history it checks against."""
    if expected is None:
        return ()
    try:
        return expected(since)
    except Exception:
        logger.warning("The tickets known of the account were not read", exc_info=True)
        return ()


def describe(quota: Quota) -> str:
    """Return a log line that tells the quota read."""
    return (
        f"Quota of {quota.utility}: {quota.used}/{MONTH_LIMIT} used in {quota.month}"
        f" ({quota.pending} may still be cancelled), {quota.day_used}/{DAY_LIMIT} on"
        f" {quota.play_date}, {quota.left} slot(s) left"
    )


def read_quota(
    booker: Booker,
    play_date: date,
    moment: str,
    report: Reporter,
    *,
    utility: str | None = None,
    sport: str | None = None,
    account_id: str | None = None,
    seen: Seen | None = None,
    expected: Expected | None = None,
) -> Quota | None:
    """Read what the account used of the quota for ``play_date`` and report it.

    Starts from any screen and leaves the history page shown, within :data:`QUOTA_SECONDS`.
    ``None`` when the read is not whole (:func:`checked`). Raises what the device raises.
    ``utility`` and ``sport`` are those of the config unless given; ``account_id`` goes into
    the event for a reading without a run, which knows whose account it is of. The cards
    read go to ``seen``; ``expected`` gives the codes the read must show.
    """
    reader = TicketReader(booker, Path(), time.monotonic() + QUOTA_SECONDS)
    since = read_since(play_date)
    tickets = read_back(booker, reader, since)
    if tickets is None or not checked(tickets, known(expected, since), seen):
        return None
    quota = count(tickets, utility or booker.labels.utility, play_date, datetime.now())
    logger.info("%s", describe(quota))
    data = quota.event_data(moment)
    if account_id is not None:
        data["account_id"] = account_id
    report(EventKind.QUOTA_READ, **data, sport=sport or booker.config.sport)
    return quota
