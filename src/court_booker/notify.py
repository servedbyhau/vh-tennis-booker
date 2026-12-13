"""Report the outcome of a run: a Windows notification, and its words for Zalo and Discord."""

from __future__ import annotations

import base64
import logging
import re
import subprocess
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from typing import Callable
from xml.sax.saxutils import escape

from court_booker.app_language import ENGLISH_SPORTS
from court_booker.config import SPORTS
from court_booker.processes import powershell
from court_booker.runner import RoundResult

logger = logging.getLogger(__name__)

Run = Callable[..., "subprocess.CompletedProcess[bytes]"]


APP_ID = "CourtBooker"
"""AppUserModelID the notifications come from; Windows shows its ``DisplayName``."""
APP_NAME = "Court Booker"
_WINDOWS_TIMEOUT = 20.0
"""Seconds PowerShell may take; it took 2.5 s on its first start of the day (2026-10-23)."""
_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)
_STDERR_LOGGED = 300
"""Characters of PowerShell's error output kept in the log."""

# Registers the AppUserModelID under HKCU (no admin rights or shortcut needed), then shows
# the toast. The XML goes in a here-string, which ends only at a line starting with '@;
# _toast_xml escapes every apostrophe, so no text can end it early.
_SCRIPT = r"""$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'Stop'
$key = 'HKCU:\Software\Classes\AppUserModelId\{app_id}'
if (-not (Test-Path $key)) {{ New-Item -Path $key | Out-Null }}
Set-ItemProperty -Path $key -Name DisplayName -Value '{app_name}'
$null = [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]
$null = [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
$xml = New-Object Windows.Data.Xml.Dom.XmlDocument
$xml.LoadXml(@'
{xml}
'@)
$toast = New-Object Windows.UI.Notifications.ToastNotification $xml
[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('{app_id}').Show($toast)
"""  # noqa: E501

DEFAULT_LANGUAGE = "vi"
TEXTS = {
    "vi": {
        "not_booked": "Không đặt được, xem Court Booker",
        "stopped": "đã dừng",
        "dry_run": " (chạy thử)",
        "quota_title": "Lần đặt tới thiếu hạn mức",
        "quota_body": "{account}{utility} còn {left}/{limit} của tháng {month}, mà đã chọn"
        " {slots} khung giờ. Đổi tài khoản trong Thiết lập.",
        "released_title": "Đã gỡ tài khoản khỏi máy",
        "released_body": "{account}{utility} đã dùng hết {limit} lượt tháng {month} ({state})."
        " Máy không đặt cho tới khi chọn tài khoản khác.",
        "held": "tạm hết, có thể được hoàn",
        "used_up": "hết hẳn",
        "test_title": "Thông báo thử",
        "test_body": "Court Booker sẽ báo kết quả ở đây sau mỗi lượt đặt sân.",
        "chat_test": "Court Booker đã kết nối. Kết quả mỗi lần đặt sân và ảnh vé sẽ gửi về đây.",
        "summary": "**Lịch sân {day}** · Thành công **{booked}/{total}** ca",
        "machine": "Máy {number}",
        "ticket": "Vé",
    },
    "en": {
        "not_booked": "Nothing booked, see Court Booker",
        "stopped": "stopped",
        "dry_run": " (dry run)",
        "quota_title": "Next booking short of quota",
        "quota_body": "{account}{utility}: {left}/{limit} left in {month}, {slots} slots chosen."
        " Choose another account in the Setup.",
        "released_title": "Account taken off the machine",
        "released_body": "{account}{utility}: all {limit} used in {month} ({state})."
        " The machine books nothing until another account is chosen.",
        "held": "full for now, may be refunded",
        "used_up": "used up",
        "test_title": "Test notification",
        "test_body": "Court Booker will report here after every booking run.",
        "chat_test": "Court Booker is linked. Each booking and its tickets will come here.",
        "summary": "**Court schedule {day}** · Booked **{booked}/{total}** slots",
        "machine": "Machine {number}",
        "ticket": "Ticket",
    },
}
"""Words of the notification, per language of the app's interface."""

REASONS = {
    "vi": {
        "slotFull": "Hết chỗ",
        "courtFull": "Sân {court} đã kín",
        "refused": "App từ chối: {message}",
        "quotaFull": "Hết hạn mức đặt sân",
        "quotaSkipped": "Bỏ qua vì đã hết hạn mức",
        "unknown": "Không rõ đã đặt được chưa, xem app Vinhomes",
        "notOpen": "Ngày chưa mở đặt",
        "stuck": "App không chuyển màn hình",
        "busy": "Đang có lượt chạy khác",
        "loggedOut": "App Vinhomes bị đăng xuất, chưa lưu tài khoản để tự đăng nhập",
        "loginRefused": "App từ chối tài khoản đã lưu: {message}",
        "loginFailed": "Chưa tự đăng nhập lại được",
        "wrongAccount": "Không chắc Vinhomes đang ở đúng tài khoản, nên không đặt",
        "notReady": "App Vinhomes chưa mở được",
        "appMissing": "App Vinhomes chưa được cài trên MuMu",
        "other": "Có lỗi, xem nhật ký",
    },
    "en": {
        "slotFull": "Fully booked",
        "courtFull": "Court {court} fully booked",
        "refused": "The app refused: {message}",
        "quotaFull": "Booking quota used up",
        "quotaSkipped": "Skipped: booking quota used up",
        "unknown": "Outcome unknown, check the Vinhomes app",
        "notOpen": "Not open for booking yet",
        "stuck": "The app did not move on",
        "busy": "Another run was in progress",
        "loggedOut": "The Vinhomes app is logged out and no login is saved",
        "loginRefused": "The app refused the saved login: {message}",
        "loginFailed": "Could not log in again",
        "wrongAccount": "Not sure Vinhomes is in the right account, so nothing was booked",
        "notReady": "The Vinhomes app did not open",
        "appMissing": "The Vinhomes app is not installed on MuMu",
        "other": "Error, see the activity log",
    },
}
"""Few words for a failure, the same as ``reasons.*`` of the app (``ui/src/i18n/locales``)."""

_PATTERNS = [
    (re.compile(r"^Slot .+ is fully booked$"), "slotFull"),
    (re.compile(r"^Court (?P<court>.+) is fully booked$"), "courtFull"),
    (re.compile(r"^The app refused the booking: (?P<message>.*)$", re.DOTALL), "refused"),
    (re.compile(r"^Booking quota used up:"), "quotaFull"),
    (re.compile(r"^Skipped: the booking quota is used up$"), "quotaSkipped"),
    (re.compile(r"^Outcome unknown:"), "unknown"),
    (re.compile(r" not open after \d+ attempt"), "notOpen"),
    (re.compile(r" but the next screen did not appear$"), "stuck"),
    (re.compile(r"^Another run is in progress"), "busy"),
    (re.compile(r"^The app is logged out"), "loggedOut"),
    (
        re.compile(r"^The app refused the saved login: (?P<message>.*); save it again", re.DOTALL),
        "loginRefused",
    ),
    (
        re.compile(
            r"stayed disabled after typing the login$|\(\d+ tap\(s\)\); check the app$"
            r"|^The app logged out again"
        ),
        "loginFailed",
    ),
    (
        re.compile(r"after logging in with the saved login|no earlier run saw the saved login"),
        "wrongAccount",
    ),
    # Runs before the saved login asked to check the login; a logout is told apart since.
    (re.compile(r"check that it is logged in$|; check the app on MuMu \d+$"), "notReady"),
    (re.compile(r" is not installed on .+; install it$"), "appMissing"),
]
"""The engine's reasons as it writes them, as in ``ui/src/reasons.ts``."""

_MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
_WEEKDAYS = {
    "vi": ("T2", "T3", "T4", "T5", "T6", "T7", "CN"),
    "en": ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"),
}


def court_name(court: str) -> str:
    """Return the short name of a court: "S6" for "S6 - Sân tennis", as the app shows it.

    A court of another sport keeps the words that name it: "S6 cầu lông" for "S6 - Sân cầu
    lông". A name without " - " stays whole.
    """
    name, _, rest = (part.strip() for part in court.partition(" - "))
    if not name or not rest:
        return court
    if rest.lower() == _TENNIS_COURT:
        return name
    words = rest.split(" ", 1)
    return f"{name} {words[-1] if words[0].lower() == _COURT_WORD else rest}"


_COURT_WORD = "sân"
_TENNIS_COURT = f"{_COURT_WORD} tennis"
"""What follows the short name of each tennis court in its name."""


def failure_reason(detail: str | None, language: str = DEFAULT_LANGUAGE) -> str:
    """Return a few words for an engine reason; an unknown one points to the activity log."""
    reasons = REASONS.get(language, REASONS[DEFAULT_LANGUAGE])
    for pattern, key in _PATTERNS:
        match = None if detail is None else pattern.search(detail)
        if match is not None:
            found = match.groupdict()
            if "court" in found:
                found["court"] = court_name(found["court"])
            return reasons[key].format(**found)
    return reasons["other"]


def format_notification(
    results: Sequence[RoundResult],
    error: str | None,
    *,
    dry_run: bool,
    interrupted: bool,
    target: date,
    court: str,
    language: str = DEFAULT_LANGUAGE,
) -> tuple[str, str]:
    """Return the title and the text of a finished run's report, the same on Windows and the chats.

    Short on purpose: the outcome's mark, the play day, the court and how many slots were
    booked, then the slots booked (or that none was). Why a slot failed, whose account and the
    rest are in the app. The court is the one the app booked when a round read it, else
    ``court``: it tells the reports of the machines apart.
    """
    if language not in TEXTS:  # the config is not validated when loaded
        language = DEFAULT_LANGUAGE
    texts = TEXTS[language]
    booked = [result for result in results if result.ok]
    if interrupted:
        mark, count = "⏹", texts["stopped"]
    else:
        total = len(results)
        count = f"{len(booked)}/{total}" if total else ""
        mark = "✅" if total and len(booked) == total else "⚠️" if booked else "❌"
    read = next((result.court for result in booked if result.court), None)
    parts = [_day(target, language), court_name(read or court), count]
    title = f"{mark} {' · '.join(part for part in parts if part)}"
    if dry_run:
        title += texts["dry_run"]
    if booked:
        body = ", ".join(slot_text(result.slot) for result in booked)
    elif interrupted:
        body = ""
    else:
        body = texts["not_booked"]
    return title, body


def slot_text(slot: str) -> str:
    """Return a slot as a report writes it: ``18:00–19:00`` for ``18:00 - 19:00``."""
    start, separator, end = slot.partition(" - ")
    return f"{start}–{end}" if separator else slot


def format_quota_warning(
    *,
    utility: str,
    month: str,
    left: int,
    limit: int,
    slots: int,
    account: str | None = None,
    language: str = DEFAULT_LANGUAGE,
    instance: int | None = None,
    sport: str | None = None,
) -> tuple[str, str]:
    """Return the title and the text of the notice that the next run has too few left.

    ``month`` is ``YYYY-MM``; ``account`` names whose account it is, if known. The ``sport``
    is named as the app's tile is in the notification's language, else as ``utility``.
    """
    if language not in TEXTS:
        language = DEFAULT_LANGUAGE
    names = SPORTS if language == DEFAULT_LANGUAGE else ENGLISH_SPORTS
    utility = names.get(sport or "", utility)
    texts = TEXTS[language]
    year, number = (int(part) for part in month.split("-"))
    shown = f"{number}/{year}" if language == DEFAULT_LANGUAGE else f"{_MONTHS[number - 1]} {year}"
    title = texts["quota_title"]
    if instance is not None:
        title = f"MuMu {instance} · {title}"
    body = texts["quota_body"].format(
        account="" if account is None else f"{account}: ",
        utility=utility,
        left=left,
        limit=limit,
        month=shown,
        slots=slots,
    )
    return title, body


def format_account_released(
    *,
    utility: str,
    month: str,
    limit: int,
    lock: str,
    account: str | None = None,
    language: str = DEFAULT_LANGUAGE,
    instance: int | None = None,
    sport: str | None = None,
) -> tuple[str, str]:
    """Return the title and the text of the notice that a locked account was taken off its
    machine; ``lock`` is ``quota.HELD`` or ``quota.USED_UP``, the rest as
    :func:`format_quota_warning` takes them."""
    if language not in TEXTS:
        language = DEFAULT_LANGUAGE
    names = SPORTS if language == DEFAULT_LANGUAGE else ENGLISH_SPORTS
    utility = names.get(sport or "", utility)
    texts = TEXTS[language]
    year, number = (int(part) for part in month.split("-"))
    shown = f"{number}/{year}" if language == DEFAULT_LANGUAGE else f"{_MONTHS[number - 1]} {year}"
    title = texts["released_title"]
    if instance is not None:
        title = f"MuMu {instance} · {title}"
    body = texts["released_body"].format(
        account="" if account is None else f"{account}: ",
        utility=utility,
        limit=limit,
        month=shown,
        state=texts[lock],
    )
    return title, body


def _day(day: date, language: str) -> str:
    """Return ``day`` as a report writes it: ``T3 01/12``, or ``Tue 1 Dec`` in English."""
    weekday = _WEEKDAYS[language][day.weekday()]
    if language == DEFAULT_LANGUAGE:
        return f"{weekday} {day.day:02d}/{day.month:02d}"
    return f"{weekday} {day.day} {_MONTHS[day.month - 1]}"


def format_chat_report(title: str, body: str) -> str:
    """Return a run's Zalo or Discord message: the report's title, then its text."""
    return f"{title}\n{body}" if body else title


def format_ticket_caption(
    *, court: str, play_date: date, slot: str, language: str = DEFAULT_LANGUAGE
) -> str:
    """Return the caption of a ticket's picture: the court, day and slot, as the chat lists it.

    The picture shows the rest, the ticket's code included.
    """
    if language not in TEXTS:  # the config is not validated when loaded
        language = DEFAULT_LANGUAGE
    return f"{court_name(court)} · {_day(play_date, language)} · {slot_text(slot)}"


def format_chat_test(language: str = DEFAULT_LANGUAGE) -> str:
    """Return the message sent to Zalo or Discord once linked, and on request."""
    return TEXTS.get(language, TEXTS[DEFAULT_LANGUAGE])["chat_test"]


def format_test_notification(language: str = DEFAULT_LANGUAGE) -> tuple[str, str]:
    """Return the title and the text of the sample notification the app sends on request."""
    texts = TEXTS.get(language, TEXTS[DEFAULT_LANGUAGE])
    return texts["test_title"], texts["test_body"]


def send_windows(title: str, body: str, run: Run | None = None) -> bool:
    """Show a Windows notification; log and return ``False`` on failure, never raise.

    A no-op outside Windows. PowerShell shows it through the WinRT toast API, with the
    script passed encoded so Vietnamese text survives the console's code page.
    """
    if run is None:
        if sys.platform != "win32":
            logger.debug("Windows notification skipped: not on Windows")
            return False
        run = subprocess.run
    script = _SCRIPT.format(app_id=APP_ID, app_name=APP_NAME, xml=_toast_xml(title, body))
    command = [
        powershell(),
        "-NoProfile",
        "-NonInteractive",
        "-EncodedCommand",
        base64.b64encode(script.encode("utf-16-le")).decode("ascii"),
    ]
    try:
        completed = run(
            command, capture_output=True, timeout=_WINDOWS_TIMEOUT, creationflags=_NO_WINDOW
        )
    except (OSError, subprocess.SubprocessError) as exc:
        logger.warning("Windows notification not shown: %s", exc)
        return False
    if completed.returncode != 0:
        stderr = completed.stderr.decode("utf-8", "replace").strip()
        logger.warning(
            "Windows notification not shown (exit code %d): %s",
            completed.returncode,
            stderr[:_STDERR_LOGGED],
        )
        return False
    logger.info("Windows notification shown")
    return True


def _toast_xml(title: str, body: str) -> str:
    """Return the toast XML with ``title`` and ``body``, apostrophes escaped too."""
    entities = {"'": "&apos;", '"': "&quot;"}
    return (
        "<toast><visual><binding template='ToastGeneric'>"
        f"<text>{escape(title, entities)}</text><text>{escape(body, entities)}</text>"
        "</binding></visual></toast>"
    )


@dataclass(frozen=True)
class SlotOutcome:
    """One slot a machine tried: booked with its ticket's code once read, or why it failed."""

    slot: str
    ok: bool
    reason: str | None = None
    code: str | None = None


@dataclass(frozen=True)
class MachineOutcome:
    """What one machine of a run did, as the history holds it once the run is over."""

    number: int
    """The machine's number as the app shows it, from 1."""
    court: str | None
    customer: str | None
    """The customer whose account it booked with, if known."""
    account: str | None
    """That account's name, if known."""
    slots: tuple[SlotOutcome, ...]
    status: str
    """The run's status: ``ok``, ``partial``, ``failed`` or ``interrupted``."""
    error: str | None = None


@dataclass(frozen=True)
class Summary:
    """The one message of a whole run: a headline (all a phone shows), the text and a tone."""

    headline: str
    text: str
    tone: str
    """``ok`` when every slot was booked, ``partial`` when some were, else ``failed``."""


def format_summary(
    machines: Sequence[MachineOutcome], target: date, language: str = DEFAULT_LANGUAGE
) -> Summary:
    """Return the one message of a run of several machines, sent once all is over and saved.

    The headline holds the play day with its year, to find it again by search, and how many
    slots were booked of all the machines'. Then a block per machine, led by what a phone's
    notification shows first: the court and the customer, then the machine and the account;
    then a line per slot, earliest first, its time and the ticket's code as code (a tap copies
    it on a phone), or the few words of why it was not booked.
    """
    if language not in TEXTS:  # the config is not validated when loaded
        language = DEFAULT_LANGUAGE
    texts = TEXTS[language]
    slots = [slot for machine in machines for slot in machine.slots]
    booked = sum(slot.ok for slot in slots)
    tone = "ok" if slots and booked == len(slots) else "partial" if booked else "failed"
    day = f"{_WEEKDAYS[language][target.weekday()]}, {target.strftime('%d/%m/%Y')}"
    headline = texts["summary"].format(day=day, booked=booked, total=len(slots))
    blocks = []
    for machine in machines:
        name = texts["machine"].format(number=machine.number)
        lead = [
            part for part in (machine.court and court_name(machine.court), machine.customer) if part
        ]
        rest = [name, *([machine.account] if machine.account else [])]
        if not lead:
            lead, rest = [name], rest[1:]
        lines = [" · ".join([f"**{' · '.join(lead)}**", *rest])]
        for slot in sorted(machine.slots, key=lambda slot: slot.slot):
            time = f"`{slot_text(slot.slot)}`"
            if slot.ok:
                ticket = f" · {texts['ticket']} `{slot.code}`" if slot.code else ""
                lines.append(f"✅ {time}{ticket}")
            else:
                lines.append(f"❌ {time} · {failure_reason(slot.reason, language)}")
        if machine.status == "interrupted":
            lines.append(f"⏹ {texts['stopped']}")
        elif not machine.slots:
            lines.append(f"❌ {failure_reason(machine.error, language)}")
        blocks.append("\n".join(lines))
    return Summary(headline, "\n\n".join(blocks), tone)
