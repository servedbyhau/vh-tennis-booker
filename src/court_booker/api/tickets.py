"""Ticket routes: the accounts' tickets as the runs and quota reads last read them, their
pictures (one, or several in a zip), the cancel of one or several in the app (``court-booker
cancel``, in its own process), and taking one off the list."""

# No `from __future__ import annotations`: FastAPI and Pydantic read the annotations at run
# time, where Python 3.9 has no `X | None`, so `Optional` is used instead.
import contextlib
import io
import re
import zipfile
from collections.abc import Mapping, Sequence
from datetime import date, datetime
from pathlib import Path
from typing import Annotated, Any, Literal, Optional

from fastapi import APIRouter, Query, Request, Response
from fastapi import Path as PathParameter
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, StringConstraints

from court_booker import history_read
from court_booker.api.context import Context
from court_booker.api.customers import Book, RecordId
from court_booker.api.errors import ManyMachinesError, NotFoundError, TicketCancelledError
from court_booker.api.history import HistoryDb
from court_booker.api.tasks import (
    TaskState,
    ask_stop,
    check_machine,
    checked_accounts,
    last,
    own_account,
    start,
    state_of,
)
from court_booker.cancel import MAX_CANCELS
from court_booker.events import EventKind
from court_booker.history import connect
from court_booker.quota import sport_of
from court_booker.tickets import ticket_status

router = APIRouter(prefix="/api", tags=["tickets"])

MAX_TICKETS = 2000
"""The most tickets one request may ask for."""


TicketStatus = Literal["registered", "processing", "cancelled", "used", "unused", "other"]
"""A ticket's status (``tickets.TicketStatus``)."""


class Ticket(BaseModel):
    """One ticket of an account, as the app's history page last showed it."""

    code: str
    """The app's booking code."""
    device: int
    """The MuMu instance whose account holds it."""
    customer: Optional[str]
    """Whose account holds it; empty if no run that read it had a chosen one."""
    account_id: Optional[str]
    """The id of that account, as the customers list it; empty as ``customer`` is."""
    account: Optional[str]
    """The account's name, else its phone number with the middle hidden."""
    court: str
    play_date: str
    slot: str
    status: TicketStatus
    status_text: str
    """The status in the app's own words, for one not known here (``other``)."""
    created_at: Optional[str]
    """When it was booked, to the minute."""
    seen_at: str
    """When a run or a quota read last read it: a status changed in the app since is not
    known."""
    has_photo: bool
    sport: Optional[str]
    """The sport of its utility (``tennis``, ``pickleball``...), empty for one not known here."""
    sent_at: Optional[str]
    """When its picture was marked sent to its customer; empty while not."""
    machine: int
    """The MuMu instance that cancels it: the check machine, which logs its account in, or the
    one that read it when no chosen account did (only that one's app has it logged in)."""


class TicketChange(BaseModel):
    """A status a read saw a ticket take."""

    status_from: Optional[TicketStatus]
    """The status before, ``None`` when the read found the ticket first."""
    status: TicketStatus
    status_text: str
    """The status in the app's own words."""
    seen_at: str
    """When the read saw it, local time."""


class MonthTicket(BaseModel):
    """A ticket of an account in a month of play, with the statuses it took."""

    code: str
    utility: str
    """The utility in the app's language, such as ``Sân Tennis``."""
    court: str
    play_date: str
    slot: str
    status: TicketStatus
    status_text: str
    created_at: Optional[str]
    seen_at: str
    """When a read last saw it: a status changed in the app since is not known."""
    changes: list[TicketChange]
    """The first one first; empty for a ticket read before they were recorded."""


Month = Annotated[
    Optional[str],
    Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$", description="YYYY-MM; this month if left out"),
]


CODE_PATTERN = r"^\d{1,20}$"
Code = Annotated[str, PathParameter(pattern=CODE_PATTERN)]
NOT_IN_FILE_NAMES = re.compile(r'[\\/:*?"<>|]')
"""Characters Windows allows in no file name."""


def machine_of(row: Mapping[str, Any], check: int) -> int:
    """Return the machine that cancels the ticket of ``row`` (see :attr:`Ticket.machine`)."""
    return row["device"] if row.get("account_id") is None else check


def photo_path(folder: Path, name: Optional[str]) -> Optional[Path]:
    """Return the picture ``name`` in ``folder`` if it is there; old ones are deleted."""
    path = None if name is None else folder / Path(name).name
    return path if path is not None and path.is_file() else None


@router.get("/tickets", response_model=list[Ticket])
def list_tickets(
    context: Context,
    db: HistoryDb,
    since: Annotated[Optional[str], Query(pattern=r"^\d{4}-\d{2}-\d{2}$")] = None,
    month: Annotated[
        Optional[str],
        Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$", description="YYYY-MM; every month if left out"),
    ] = None,
    limit: Annotated[int, Query(ge=1, le=MAX_TICKETS)] = history_read.DEFAULT_TICKETS,
) -> list[dict[str, Any]]:
    """List every machine's tickets, the latest day of play first, by slot within a day.

    ``since`` keeps the tickets played that day or later, ``month`` those played in that month.
    """
    folder = context.data.tickets
    check = check_machine(context)
    return [
        {
            **row,
            # From the app's words: a ticket recorded before a status was known here shows it.
            "status": ticket_status(row["status_text"]),
            "has_photo": photo_path(folder, row["photo"]) is not None,
            "sport": sport_of(row["utility"]),
            "machine": machine_of(row, check),
        }
        for row in history_read.list_tickets(db, since=since, month=month, limit=limit)
    ]


@router.get(
    "/tickets/{code}/photo",
    response_class=FileResponse,
    responses={200: {"content": {"image/png": {}}, "description": "The ticket's picture"}},
)
def ticket_photo(
    context: Context,
    db: HistoryDb,
    code: Code,
) -> FileResponse:
    """Answer with the picture of a ticket, down to its directions link."""
    path = photo_path(context.data.tickets, history_read.ticket_photo(db, code))
    if path is None:
        raise NotFoundError(f"No picture of ticket {code}")
    # Checked each time: a later run may have taken it again.
    return FileResponse(path, media_type="image/png", headers={"Cache-Control": "no-cache"})


def photo_name(row: Mapping[str, Any]) -> str:
    """Name a ticket's picture in a zip by day first, as the UI saves one ("2026-10-16
    18h00-19h00 Sân 6 1234567.png")."""
    slot = row["slot"].replace(" ", "").replace(":", "h")
    name = " ".join([row["play_date"], slot, row["court"], row["code"]])
    return f"{NOT_IN_FILE_NAMES.sub('', name)}.png"


@router.get(
    "/tickets/photos",
    response_class=Response,
    responses={200: {"content": {"application/zip": {}}, "description": "The pictures"}},
)
def ticket_photos(
    context: Context,
    db: HistoryDb,
    code: Annotated[
        list[Annotated[str, StringConstraints(pattern=CODE_PATTERN)]],
        Query(min_length=1, max_length=MAX_TICKETS),
    ],
) -> Response:
    """Answer with the pictures of the tickets ``code`` in a zip, those that have one.

    404 when none of them has a picture.
    """
    pictures: dict[str, Path] = {}
    for one in dict.fromkeys(code):
        row = history_read.get_ticket(db, one)
        path = None if row is None else photo_path(context.data.tickets, row["photo"])
        if row is not None and path is not None:
            pictures[photo_name(row)] = path
    if not pictures:
        raise NotFoundError("None of the tickets has a picture")
    data = io.BytesIO()
    # Stored: a PNG is compressed already.
    with zipfile.ZipFile(data, "w", zipfile.ZIP_STORED) as archive:
        for name, path in pictures.items():
            archive.write(path, name)
    name = f"tickets-{date.today().isoformat()}.zip"
    return Response(
        data.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{name}"'},
    )


@router.get("/tickets/cancel", response_model=TaskState)
def read_cancel(request: Request, db: HistoryDb) -> TaskState:
    """Show the cancel started last: of which tickets, on which machine, how each went (as
    their ``ticket_cancelled`` and ``ticket_not_cancelled`` events tell), and how it ended."""
    task = last(request, "cancel")
    if task is None:
        return state_of(None)
    outcomes = history_read.task_outcomes(
        db, task.started_at, EventKind.TICKET_CANCELLED, EventKind.TICKET_NOT_CANCELLED, "code"
    )
    return state_of(task, outcomes)


class CancelRequest(BaseModel):
    """The tickets to cancel in one go."""

    codes: list[Annotated[str, StringConstraints(pattern=CODE_PATTERN)]] = Field(
        min_length=1, max_length=MAX_CANCELS
    )


def start_cancels(
    context: Context,
    db: HistoryDb,
    book: Book,
    request: Request,
    codes: Sequence[str],
    code: Optional[str] = None,
) -> TaskState:
    """Cancel the tickets ``codes`` one after another on their :attr:`Ticket.machine`.

    The check machine logs each account in for its tickets, as a quota read does. Refused when
    a ticket is not recorded or its account removed (404 ``not_found``), when one is cancelled
    already (409 ``ticket_cancelled``), when they are of different machines (409
    ``many_machines``: one read with no chosen account only its own machine cancels), as
    :func:`court_booker.api.tasks.checked_accounts` refuses, and as
    :func:`court_booker.api.tasks.start` refuses (around the scheduled run, or another run or
    task going on). The cancel checks again itself.
    """
    check = check_machine(context)
    rows = []
    for one in dict.fromkeys(codes):
        row = history_read.get_ticket(db, one)
        if row is None:
            raise NotFoundError(f"No ticket {one}")
        if row["status"] == "cancelled":
            raise TicketCancelledError(f"Ticket {one} is cancelled already")
        rows.append(row)
    machines = {machine_of(row, check) for row in rows}
    if len(machines) > 1:
        raise ManyMachinesError(f"The tickets are of MuMu {sorted(machines)}: cancel them apart")
    machine = machines.pop()
    accounts = [row["account_id"] for row in rows if row.get("account_id") is not None]
    order = checked_accounts(context, book, accounts) if accounts else []
    own = own_account(book, machine)

    def place(row: Mapping[str, Any]) -> int:
        """The machine's own account's tickets first, then each account's, as the task goes."""
        account = row.get("account_id")
        return -1 if account is None or account == own else order.index(account)

    items = [row["code"] for row in sorted(rows, key=place)]
    single = rows[0].get("account_id") if len(rows) == 1 else None
    return start(request, context, "cancel", machine, ["cancel", *items], code, single, items=items)


@router.post("/tickets/cancel", status_code=202, response_model=TaskState)
def start_cancel_many(
    context: Context, db: HistoryDb, book: Book, request: Request, asked: CancelRequest
) -> TaskState:
    """Cancel several tickets in the app in one go, about a minute each; refused as
    :func:`start_cancels` refuses."""
    return start_cancels(context, db, book, request, asked.codes)


@router.post("/tickets/cancel/stop", status_code=204, response_class=Response)
def stop_cancel(context: Context, request: Request) -> Response:
    """Ask the cancel going on to stop once the ticket it cancels is done.

    It then logs the check machine's own account in again, and tells each ticket left as not
    cancelled (``Stopped by the user``). Nothing is asked when no cancel goes on.
    """
    ask_stop(context, request, "cancel")
    return Response(status_code=204)


@router.post("/tickets/{code}/cancel", status_code=202, response_model=TaskState)
def start_cancel(
    context: Context, db: HistoryDb, book: Book, request: Request, code: Code
) -> TaskState:
    """Cancel the ticket in the app of its :attr:`Ticket.machine`; it takes about a minute.

    Refused as :func:`start_cancels` refuses.
    """
    return start_cancels(context, db, book, request, [code], code)


class SentMark(BaseModel):
    """Whether a ticket's picture was sent to its customer."""

    sent: bool


@router.delete("/tickets/{code}", status_code=204, response_class=Response)
def hide_ticket(context: Context, code: Code) -> Response:
    """Take the ticket off the list for good, a cancelled one mostly; 404 for one not recorded.

    It stays as it is in the app: a ticket to cancel there is cancelled first.
    """
    at = datetime.now().isoformat(timespec="seconds")
    with contextlib.closing(connect(context.data.database)) as db:
        if not history_read.hide_ticket(db, code, at):
            raise NotFoundError(f"No ticket {code}")
    return Response(status_code=204)


@router.put("/tickets/{code}/sent", status_code=204, response_class=Response)
def mark_ticket_sent(context: Context, code: Code, mark: SentMark) -> Response:
    """Mark the ticket sent to its customer now, or not sent; 404 for a ticket not recorded."""
    at = datetime.now().isoformat(timespec="seconds") if mark.sent else None
    with contextlib.closing(connect(context.data.database)) as db:
        if not history_read.mark_sent(db, code, at):
            raise NotFoundError(f"No ticket {code}")
    return Response(status_code=204)


@router.get("/customer-accounts/{account_id}/tickets", response_model=list[MonthTicket])
def list_month_tickets(book: Book, account_id: RecordId, month: Month = None) -> list[MonthTicket]:
    """The account's tickets played in the month, by day and slot, each with the statuses its
    reads saw it take: what its quota of the month is counted from.

    Kept the 12 whole months before this one (``retention.kept_since``); a month before that
    is empty.
    """
    book.account(account_id)
    rows = history_read.month_tickets(book.db, account_id, month or date.today().isoformat()[:7])
    return [MonthTicket(**row) for row in rows]
