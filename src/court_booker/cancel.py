"""Cancel tickets in the Vinhomes app, as a resident does: ``court-booker cancel <code>...``.

From any screen: the history page (as :class:`~court_booker.tickets.TicketReader` opens it),
the ticket's card, its page, "Hủy tiện ích" at its top right, then "Xác nhận" in the dialog
that asks "Bạn chắc chắn muốn hủy tiện ích?". The app says "Huỷ tiện ích thành công" and shows
the history page again, its card still with the old status until the page is opened again
(field notes, "History page"). So a ticket counts as cancelled only once a page opened after
the tap shows it so; the history then takes its status, and the quota of its utility is read
again (a cancelled ticket counts no more). A few hours before its slot the ticket's page shows
no "Hủy tiện ích" any more: the cancel then ends at once as too late (:data:`TOO_LATE`).
Once cancelled, the ticket is pictured again, its page reading "Đã huỷ", and that picture takes
the place of the one taken when it was booked, so the user sees it cancelled.
Several tickets are cancelled in one go, each account's together; the quota is read once after
the last of an account's tickets of a utility.

It is a task on the machine's app (:mod:`court_booker.machine_task`): no run in the history,
its steps in the activity log, the machine's run lock held, refused around the scheduled run.
"""

from __future__ import annotations

import argparse
import contextlib
import logging
import sqlite3
import time
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path
from typing import Any, Callable

from court_booker import history_read
from court_booker.config import Config
from court_booker.errors import (
    CourtBookerError,
    DeviceNotRespondingError,
    NavigationError,
    TicketNotCancelledError,
    TicketTooLateError,
)
from court_booker.events import EventKind, Reporter
from court_booker.flow import Booker
from court_booker.history import History
from court_booker.machine_task import Job, account_of, run_task, task_parser
from court_booker.paths import data_folder
from court_booker.quota import CANCEL, read_quota, settled_page, sport_of
from court_booker.screen import Match, Node, Screen
from court_booker.tickets import CANCELLED, Ticket, TicketReader, cards, ticket_details

logger = logging.getLogger(__name__)

CANCEL_SECONDS = 150.0
"""Longest time from the history page to the ticket shown cancelled and pictured again; the
page may show the cancel well over a minute late (:data:`_SHOWN_WAIT`)."""
_CARD_PAGES = 3
"""Swipes down the history page to find the card: a ticket still to be played was booked at
most two days before, so it is among the newest."""
_BUTTON_WAIT = 3.0
"""How long the ticket's page may show without its cancel button before the cancel is taken
as too late: the button sits in the page's top bar, which shows with the page."""
TOO_LATE = "The app no longer offers to cancel this ticket"
"""The reason of a ticket too close to its slot to cancel; the UI tells it by these words."""
_DIALOG_WAIT = 5.0
_GONE_WAIT = 10.0
"""How long the question may stay after "Xác nhận"."""
_SHOWN_WAIT = 90.0
"""How long after "Xác nhận" the history page is opened again until it shows the ticket
cancelled. It most often does at once, but twice in 45 cancels it read the old status for the
8 s then given, and the ticket read cancelled 47 and 77 s after the confirm (2026-12-21,
2026-12-30): it had been cancelled all the same."""
_CHECK_PAUSE = 3.0
"""Pause between two openings of the history page while it still reads the old status."""
MAX_CANCELS = 20
"""The most tickets one task cancels, about a minute each."""


def cancel_ticket(
    booker: Booker,
    code: str,
    deadline: float,
    clock: Callable[[], float] = time.monotonic,
    sleep: Callable[[float], None] = time.sleep,
    folder: Path | None = None,
) -> tuple[list[Ticket], str | None]:
    """Cancel ticket ``code`` before ``deadline`` on ``clock``; return the cards read after.

    Those are the cards of a history page opened after the cancel, which show it cancelled,
    with the name of the picture of the ticket then saved in ``folder`` (``None`` without a
    folder, or when it could not be taken: the cancel stands all the same). One cancelled
    already is left as it is. Raises :class:`NavigationError` when a screen of
    the way does not show (nothing was confirmed then), :class:`TicketTooLateError` when the
    ticket's page offers no cancel, and :class:`TicketNotCancelledError` when the ticket still
    reads as before after "Xác nhận".
    """
    reader = TicketReader(booker, folder or Path(), deadline, clock, sleep)
    ticket, card, listed = _find(booker, reader, code, clock, sleep)
    if ticket.status == CANCELLED:
        logger.info("Ticket %s is cancelled already", code)
        return listed, None
    labels = booker.labels

    def left() -> float:
        return max(0.0, deadline - clock())

    booker.tap(card)
    page_seen: list[float] = []

    def button(screen: Screen) -> Node | bool | None:
        """The cancel button; ``False`` once the ticket's page has long shown without it."""
        if ticket_details(screen, code) is None:
            return None
        found = screen.find(Match(desc=labels.cancel_ticket, clickable=True))
        if found is not None:
            return found
        if not page_seen:
            page_seen.append(time.monotonic())
        return False if time.monotonic() - page_seen[0] >= _BUTTON_WAIT else None

    shown = booker.wait_for(button, left())
    if shown is None:
        raise NavigationError(f"Ticket {code} did not show its page")
    if not isinstance(shown[0], Node):
        logger.info("Ticket %s shows no cancel button: too late to cancel", code)
        raise TicketTooLateError(TOO_LATE)
    booker.tap(shown[0])
    asked = booker.wait_for(
        lambda screen: _confirm_button(screen, labels.cancel_question, labels.confirm),
        min(_DIALOG_WAIT, left()),
    )
    if asked is None:
        raise NavigationError("The question before cancelling did not show")
    booker.tap(asked[0])
    logger.info("Cancelling ticket %s confirmed", code)
    gone = booker.wait_for(
        lambda screen: (
            None if _confirm_button(screen, labels.cancel_question, labels.confirm) else True
        ),
        min(_GONE_WAIT, left()),
    )
    if gone is None:
        raise TicketNotCancelledError("The question before cancelling stayed after the confirm")
    status = ticket.status_text
    until = min(deadline, clock() + _SHOWN_WAIT)
    while True:
        try:
            now, _, listed = _find(booker, reader, code, clock, sleep)
        except NavigationError as exc:  # read again, as the page may not have loaded
            logger.warning("%s", exc)
        else:
            status = now.status_text
            if now.status == CANCELLED:
                logger.info("Ticket %s cancelled: %s", code, status)
                return listed, None if folder is None else _picture(reader, now)
            logger.info("Ticket %s still reads %r: the page is opened again", code, status)
        if clock() + _CHECK_PAUSE >= until:
            break
        sleep(_CHECK_PAUSE)
    raise TicketNotCancelledError(f"Ticket {code} still reads {status!r} after the cancel")


def _picture(reader: TicketReader, ticket: Ticket) -> str | None:
    """Take the picture of ``ticket``, cancelled, from the history page; ``None`` if it fails."""
    try:
        reader.take_picture(ticket)
    except DeviceNotRespondingError:
        raise
    except CourtBookerError as exc:  # the ticket is cancelled: this only logs
        logger.warning("No picture of cancelled ticket %s: %s", ticket.code, exc)
    return reader.collected.photos.get(ticket.code)


def _find(
    booker: Booker,
    reader: TicketReader,
    code: str,
    clock: Callable[[], float],
    sleep: Callable[[float], None],
) -> tuple[Ticket, Node, list[Ticket]]:
    """Return ticket ``code`` and its card from the history page, with the cards read."""
    screen = reader.open_history()
    for _ in range(_CARD_PAGES + 1):
        listed = cards(screen)
        for ticket, node in listed:
            if ticket.code == code:
                return ticket, node, [shown for shown, _ in listed]
        if clock() >= reader.deadline:
            break
        booker.scroll_page(screen)
        screen = settled_page(booker, clock, sleep)
    raise NavigationError(f"Ticket {code} is not among the newest on the history page")


def _confirm_button(screen: Screen, question: str, confirm: str) -> Node | None:
    """Return the dialog's confirm button if ``screen`` asks whether to cancel."""
    if screen.find(Match(contains=question)) is None:
        return None
    return screen.find(Match(desc=confirm, clickable=True))


def build_parser() -> argparse.ArgumentParser:
    parser = task_parser(
        "court-booker cancel",
        "Cancel tickets in the Vinhomes app of a MuMu instance, then read their quota.",
    )
    parser.add_argument("code", nargs="+", help="each ticket's booking code (Mã đặt)")
    return parser


@dataclass(frozen=True)
class _Recorded:
    """What the history holds of a ticket before its cancel."""

    account: str | None
    """The id of the account that holds it, ``None`` when no run that read it had one chosen."""
    quota: tuple[str, str] | None
    """Its utility and month of play, whose quota its cancel gives back."""


def recorded(codes: Sequence[str]) -> dict[str, _Recorded]:
    """Return what the history holds of each of ``codes``; a failure leaves them all unknown."""
    try:
        with contextlib.closing(history_read.open_read_only(data_folder().database)) as db:
            rows = {code: history_read.get_ticket(db, code) for code in codes}
    except (sqlite3.Error, OSError) as exc:
        logger.warning("The tickets' accounts could not be read: %s", exc)
        return {}
    return {
        code: _Recorded(row.get("account_id"), (row["utility"], row["play_date"][:7]))
        for code, row in rows.items()
        if row is not None
    }


def main(argv: list[str]) -> int:
    """Run ``court-booker cancel``; the exit codes are a run's (0 cancelled, 1 not).

    Each ticket is cancelled with its account logged in: ``--account`` for all, else the one
    the history holds it of (the machine's own for one it holds of none). The quota of a
    utility is read once its account's last ticket of it in the month is done.
    """
    parser = build_parser()
    args = parser.parse_args(argv)
    codes = list(dict.fromkeys(args.code))
    if args.account is not None and len(args.account) > 1:
        parser.error("one --account at most: it logs in for every ticket")
    if len(codes) > MAX_CANCELS:
        parser.error(f"{MAX_CANCELS} tickets at most in one go")
    known = recorded(codes)

    def account_for(code: str) -> str | None:
        if args.account:
            return args.account[0]
        found = known.get(code)
        return None if found is None else found.account

    # The quota each ticket gives back, read once after the last of its account, utility and
    # month: the jobs of one account are done together, in the order named (machine_task.plan).
    def group_of(code: str) -> tuple[str | None, Any]:
        found = known.get(code)
        return account_for(code), code if found is None else found.quota

    last_of = {group_of(code): code for code in codes}
    owed: dict[tuple[str | None, Any], Ticket] = {}

    def job_for(code: str) -> Job:
        group = group_of(code)

        def work(booker: Booker, config: Config, history: History | None, report: Reporter) -> int:
            failure: CourtBookerError | None = None
            try:
                owed[group] = _cancel(booker, config, history, report, code)
            except DeviceNotRespondingError:
                raise
            except CourtBookerError as exc:  # those cancelled before give their quota back
                failure = exc
            cancelled = owed.pop(group, None) if last_of[group] == code else None
            if cancelled is not None:
                _read_quota(booker, history, report, config, cancelled)
            if failure is not None:
                raise failure
            return 0

        return Job(work, account_for(code), {"code": code})

    return run_task(
        args, "cancel", [job_for(code) for code in codes], EventKind.TICKET_NOT_CANCELLED
    )


def _cancel(
    booker: Booker, config: Config, history: History | None, report: Reporter, code: str
) -> Ticket:
    """Cancel ticket ``code``, tell it and record the cards read after; return the ticket."""
    listed, picture = cancel_ticket(
        booker, code, time.monotonic() + CANCEL_SECONDS, folder=data_folder().tickets
    )
    ticket = next(shown for shown in listed if shown.code == code)
    report(
        EventKind.TICKET_CANCELLED,
        code=ticket.code,
        utility=ticket.utility,
        court=ticket.court,
        play_date=ticket.play_date,
        slot=ticket.slot,
    )
    if history is not None:
        photos = {} if picture is None else {code: picture}
        history.save_tickets(config.mumu_index, listed, photos, datetime.now())
    return ticket


def _read_quota(
    booker: Booker, history: History | None, report: Reporter, config: Config, ticket: Ticket
) -> None:
    """Read the quota ``ticket`` gave back; a failure but the device's only logs."""
    try:
        read_quota(
            booker,
            date.fromisoformat(ticket.play_date),
            CANCEL,
            report,
            utility=ticket.utility,
            sport=sport_of(ticket.utility),
            account_id=account_of(history),
            seen=None if history is None else history.seen_on(config.mumu_index),
        )
    except DeviceNotRespondingError:
        raise
    except Exception as exc:  # the ticket is cancelled: this only logs
        logger.warning("Quota not read after the cancel: %s", exc)
