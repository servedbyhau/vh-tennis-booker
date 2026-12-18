"""Notification tests with a fake PowerShell; no toast."""

import base64
import json
import re
import subprocess
import sys
from datetime import date
from pathlib import Path

import pytest

from court_booker.notify import (
    REASONS,
    MachineOutcome,
    SlotOutcome,
    court_name,
    failure_reason,
    format_account_released,
    format_chat_report,
    format_chat_test,
    format_notification,
    format_quota_warning,
    format_summary,
    format_ticket_caption,
    send_windows,
)
from court_booker.runner import RoundResult

RESULTS = [
    RoundResult("18:00 - 19:00", True, "booked", 4.2),
    RoundResult("19:00 - 20:00", False, "Slot 19:00 - 20:00 is fully booked", 2.1),
]


TARGET = date(2026, 10, 26)
COURT = "S6 - Sân tennis"


def notification(results, error=None, language="vi", dry_run=False, interrupted=False):
    return format_notification(
        results,
        error,
        dry_run=dry_run,
        interrupted=interrupted,
        target=TARGET,
        court=COURT,
        language=language,
    )


def test_the_report_is_short_the_day_the_court_and_the_slots_booked():
    assert notification(RESULTS) == ("⚠️ T2 26/10 · S6 · 1/2", "18:00–19:00")
    assert notification(RESULTS, language="en") == ("⚠️ Mon 26 Oct · S6 · 1/2", "18:00–19:00")


def test_every_slot_booked_is_marked_done():
    both = [RoundResult("18:00 - 19:00", True, "booked", 4.2)] * 2
    both[1] = RoundResult("19:00 - 20:00", True, "booked", 3.1)

    assert notification(both) == ("✅ T2 26/10 · S6 · 2/2", "18:00–19:00, 19:00–20:00")


def test_the_report_names_the_court_the_app_booked():
    booked = [RoundResult("18:00 - 19:00", True, "booked", 4.2, court="S9 - Sân tennis")]

    assert notification(booked)[0] == "✅ T2 26/10 · S9 · 1/1"


def test_nothing_booked_points_to_the_app():
    failed = [RoundResult("19:00 - 20:00", False, "Slot 19:00 - 20:00 is fully booked", 2.1)]

    assert notification(failed) == ("❌ T2 26/10 · S6 · 0/1", "Không đặt được, xem Court Booker")
    assert notification([], "MuMu did not start", language="en") == (
        "❌ Mon 26 Oct · S6",
        "Nothing booked, see Court Booker",
    )


def test_the_report_of_a_dry_run_says_so():
    passed = [RoundResult("18:00 - 19:00", True, "dry run passed", 3.0)]

    assert notification(passed, dry_run=True)[0] == "✅ T2 26/10 · S6 · 1/1 (chạy thử)"
    assert notification(passed, dry_run=True, language="en")[0].endswith("1/1 (dry run)")


def test_a_stopped_run_lists_the_slots_it_booked():
    assert notification(RESULTS[:1], "interrupted", interrupted=True) == (
        "⏹ T2 26/10 · S6 · đã dừng",
        "18:00–19:00",
    )
    assert notification([], "interrupted", interrupted=True) == ("⏹ T2 26/10 · S6 · đã dừng", "")


def test_an_unknown_language_falls_back_to_vietnamese():
    assert notification(RESULTS, language="fr")[0] == "⚠️ T2 26/10 · S6 · 1/2"


@pytest.mark.parametrize(
    ("court", "name"),
    [
        ("S6 - Sân tennis", "S6"),
        ("S10 - Sân tennis", "S10"),
        ("S6 - Sân cầu lông", "S6 cầu lông"),
        ("S9 - Sân Pickleball", "S9 Pickleball"),
        ("S10 - Sân tập bóng rổ 01", "S10 tập bóng rổ 01"),
        ("Sân tennis", "Sân tennis"),
    ],
)
def test_a_court_is_named_short_with_its_sport_unless_tennis(court, name):
    assert court_name(court) == name


@pytest.mark.parametrize(
    ("detail", "vi", "en"),
    [
        ("Slot 19:00 - 20:00 is fully booked", "Hết chỗ", "Fully booked"),
        ("Court S6 - Sân tennis is fully booked", "Sân S6 đã kín", "Court S6 fully booked"),
        (
            "The app refused the booking: Quá số lần\nđặt",
            "App từ chối: Quá số lần\nđặt",
            "The app refused: Quá số lần\nđặt",
        ),
        (
            "Booking quota used up: Căn hộ đã hết hạn mức đăng ký tiện ích cho phép.",
            "Hết hạn mức đặt sân",
            "Booking quota used up",
        ),
        (
            "Skipped: the booking quota is used up",
            "Bỏ qua vì đã hết hạn mức",
            "Skipped: booking quota used up",
        ),
        (
            "Outcome unknown: no ticket 30 s after confirming",
            "Không rõ đã đặt được chưa, xem app Vinhomes",
            "Outcome unknown, check the Vinhomes app",
        ),
        ("Date 26 not open after 12 attempts", "Ngày chưa mở đặt", "Not open for booking yet"),
        (
            "Tapped 'Tiếp tục' but the next screen did not appear",
            "App không chuyển màn hình",
            "The app did not move on",
        ),
        (
            "The app did not show 'Tiện ích'; check that it is logged in",  # before the login
            "App Vinhomes chưa mở được",
            "The Vinhomes app did not open",
        ),
        (
            "The app did not show 'Tiện ích' or 'Utilities' in 180 s; check the app on MuMu 0",
            "App Vinhomes chưa mở được",
            "The Vinhomes app did not open",
        ),
        (
            "The app is logged out (the account logged in on another device): log in again "
            "on MuMu 0, or save the login in the app's setup so a run logs in by itself",
            "App Vinhomes bị đăng xuất, chưa lưu tài khoản để tự đăng nhập",
            "The Vinhomes app is logged out and no login is saved",
        ),
        (
            "The app refused the saved login: Sai mật khẩu. Vui lòng thử lại; save it again in "
            "the app's setup (the app locks an account after 5 wrong passwords)",
            "App từ chối tài khoản đã lưu: Sai mật khẩu. Vui lòng thử lại",
            "The app refused the saved login: Sai mật khẩu. Vui lòng thử lại",
        ),
        (
            "Neither the home screen nor a message showed 30 s after 'Đăng nhập' (3 tap(s)); "
            "check the app",
            "Chưa tự đăng nhập lại được",
            "Could not log in again",
        ),
        (
            "Button not found: 'S6 - Sân tennis'",
            "Có lỗi, xem nhật ký",
            "Error, see the activity log",
        ),
        (None, "Có lỗi, xem nhật ký", "Error, see the activity log"),
    ],
)
def test_failure_reasons_read_as_in_the_app(detail, vi, en):
    assert failure_reason(detail, "vi") == vi
    assert failure_reason(detail, "en") == en


@pytest.mark.parametrize("language", ["vi", "en"])
def test_reasons_match_the_app_translations(language):
    locale = Path(__file__).resolve().parents[1] / "ui" / "src" / "i18n" / "locales"
    reasons = json.loads((locale / f"{language}.json").read_text(encoding="utf-8"))["reasons"]

    assert {key: re.sub(r"\{\{(\w+)\}\}", r"{\1}", text) for key, text in reasons.items()} == (
        REASONS[language]
    )


def completed(returncode=0, stderr=b""):
    return subprocess.CompletedProcess([], returncode, b"", stderr)


def test_send_windows_runs_an_encoded_powershell_script():
    calls = []

    def run(command, **kwargs):
        calls.append((command, kwargs))
        return completed()

    assert send_windows("Đặt sân 26/10: 1/2 thành công", "✅ a\n❌ <b> & 'c'", run=run)
    (command, kwargs), *_ = calls
    assert Path(command[0]).parts[-4:] == (
        "System32",
        "WindowsPowerShell",
        "v1.0",
        "powershell.exe",
    )
    assert command[1:4] == ["-NoProfile", "-NonInteractive", "-EncodedCommand"]
    script = base64.b64decode(command[4]).decode("utf-16-le")
    assert r"AppUserModelId\CourtBooker'" in script
    assert "-Value 'Court Booker'" in script
    assert "<text>Đặt sân 26/10: 1/2 thành công</text>" in script
    assert "<text>✅ a\n❌ &lt;b&gt; &amp; &apos;c&apos;</text>" in script
    assert "CreateToastNotifier('CourtBooker')" in script
    assert kwargs["capture_output"] is True
    assert kwargs["timeout"] > 0


def test_a_title_cannot_end_the_scripts_here_string():
    calls = []

    def run(command, **kwargs):
        calls.append(command)
        return completed()

    send_windows("x\n'@\nRemove-Item C:\\", "", run=run)

    script = base64.b64decode(calls[0][4]).decode("utf-16-le")
    assert "\n'@\n" not in script.split("$xml.LoadXml(@'", 1)[1].split("\n'@)", 1)[0]


@pytest.mark.parametrize(
    "outcome",
    [
        completed(1, b"#< CLIXML\nToast failed"),
        OSError("powershell.exe not found"),
        subprocess.TimeoutExpired("powershell.exe", 20),
    ],
)
def test_a_notification_failure_is_logged_not_raised(outcome, caplog):
    def run(command, **kwargs):
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    assert send_windows("title", "body", run=run) is False
    assert "Windows notification not shown" in caplog.text


def test_send_windows_does_nothing_outside_windows(monkeypatch):
    monkeypatch.setattr(sys, "platform", "linux")

    assert send_windows("title", "body") is False


@pytest.mark.parametrize(
    ("language", "title", "body"),
    [
        (
            "vi",
            "MuMu 1 · Lần đặt tới thiếu hạn mức",
            "Nhóm 68 · 09••62: Sân Tennis còn 1/8 của tháng 11/2026, mà đã chọn 2 khung giờ."
            " Đổi tài khoản trong Thiết lập.",
        ),
        (
            "en",
            "MuMu 1 · Next booking short of quota",
            "Nhóm 68 · 09••62: Sân Tennis: 1/8 left in Nov 2026, 2 slots chosen."
            " Choose another account in the Setup.",
        ),
    ],
)
def test_the_quota_warning_names_the_account_and_what_is_left(language, title, body):
    shown = format_quota_warning(
        utility="Sân Tennis",
        month="2026-11",
        left=1,
        limit=8,
        slots=2,
        account="Nhóm 68 · 09••62",
        language=language,
        instance=1,
    )

    assert shown == (title, body)


@pytest.mark.parametrize(
    ("language", "lock", "title", "body"),
    [
        (
            "vi",
            "held",
            "MuMu 1 · Đã gỡ tài khoản khỏi máy",
            "Nhóm 68 · 09••62: Sân Tennis đã dùng hết 8 lượt tháng 11/2026 (tạm hết, có thể"
            " được hoàn). Máy không đặt cho tới khi chọn tài khoản khác.",
        ),
        (
            "en",
            "used_up",
            "MuMu 1 · Account taken off the machine",
            "Nhóm 68 · 09••62: Tennis: all 8 used in Nov 2026 (used up). The machine books"
            " nothing until another account is chosen.",
        ),
    ],
)
def test_the_release_notice_names_the_account_and_why(language, lock, title, body):
    shown = format_account_released(
        utility="Sân Tennis",
        month="2026-11",
        limit=8,
        lock=lock,
        account="Nhóm 68 · 09••62",
        language=language,
        instance=1,
        sport="tennis",
    )

    assert shown == (title, body)


def test_the_quota_warning_without_an_account_starts_with_the_sport():
    _, body = format_quota_warning(utility="Sân Tennis", month="2026-11", left=0, limit=8, slots=1)

    assert body.startswith("Sân Tennis còn 0/8")


def test_the_quota_warning_names_the_sport_in_its_language():
    def body(language):
        return format_quota_warning(
            utility="Sân Pickleball",
            month="2026-11",
            left=1,
            limit=8,
            slots=2,
            language=language,
            sport="pickleball",
        )[1]

    assert body("en").startswith("Pickleball: 1/8 left in Nov 2026")
    assert body("vi").startswith("Sân Pickleball còn 1/8")


def test_the_chat_report_is_the_same_as_windows():
    assert format_chat_report("✅ T2 30/11 · S6 · 1/1", "17:00–18:00") == (
        "✅ T2 30/11 · S6 · 1/1\n17:00–18:00"
    )
    assert format_chat_report("⏹ T2 30/11 · S6 · đã dừng", "") == "⏹ T2 30/11 · S6 · đã dừng"


@pytest.mark.parametrize(
    ("language", "caption"),
    [
        ("vi", "S6 · T2 30/11 · 17:00–18:00"),
        ("en", "S6 · Mon 30 Nov · 17:00–18:00"),
        ("fr", "S6 · T2 30/11 · 17:00–18:00"),
    ],
)
def test_a_ticket_s_caption_is_its_court_day_and_slot(language, caption):
    assert (
        format_ticket_caption(
            court="S6 - Sân tennis",
            play_date=date(2026, 11, 30),
            slot="17:00 - 18:00",
            language=language,
        )
        == caption
    )


def test_the_chat_test_message_is_in_the_saved_language():
    assert format_chat_test("vi").startswith("Court Booker đã kết nối.")
    assert format_chat_test("en").startswith("Court Booker is linked.")


MORNING = [
    MachineOutcome(
        1,
        "S6 - Sân tennis",
        "Nhóm Tennis 68",
        "BONBON",
        (
            SlotOutcome("18:00 - 19:00", True, code="2585458"),
            SlotOutcome("19:00 - 20:00", True, code="2585564"),
        ),
        "ok",
    ),
    MachineOutcome(
        2,
        "S10 - Sân tennis",
        "Nhóm Tennis 68",
        "Viết Quang (A Hội)",
        (
            SlotOutcome("19:00 - 20:00", True, code="2585463"),
            SlotOutcome("18:00 - 19:00", False, "Court S10 - Sân tennis is fully booked"),
        ),
        "partial",
    ),
    MachineOutcome(
        3,
        "S10 - Sân tennis",
        "Nhóm Tennis 68",
        "Hậu Phạm",
        (SlotOutcome("17:00 - 18:00", True, code="2585457"),),
        "ok",
    ),
]


def test_the_summary_puts_every_machine_in_one_message():
    summary = format_summary(MORNING, date(2026, 12, 12))

    assert summary.headline == "**Lịch sân T7, 12/12/2026** · Thành công **4/5** ca"
    assert summary.tone == "partial"
    assert summary.text == (
        "**S6 · Nhóm Tennis 68** · Máy 1 · BONBON\n"
        "✅ `18:00–19:00` · Vé `2585458`\n"
        "✅ `19:00–20:00` · Vé `2585564`\n"
        "\n"
        "**S10 · Nhóm Tennis 68** · Máy 2 · Viết Quang (A Hội)\n"
        "❌ `18:00–19:00` · Sân S10 đã kín\n"
        "✅ `19:00–20:00` · Vé `2585463`\n"
        "\n"
        "**S10 · Nhóm Tennis 68** · Máy 3 · Hậu Phạm\n"
        "✅ `17:00–18:00` · Vé `2585457`"
    )


def test_the_summary_tone_follows_the_slots_booked():
    assert format_summary(MORNING[:1], date(2026, 12, 11)).tone == "ok"
    failed = MachineOutcome(3, None, None, None, (), "failed", "The app is logged out on MuMu 2")
    summary = format_summary([failed], date(2026, 12, 11), "en")
    assert summary.tone == "failed"
    assert summary.headline == "**Court schedule Fri, 11/12/2026** · Booked **0/0** slots"
    assert summary.text == (
        "**Machine 3**\n❌ The Vinhomes app is logged out and no login is saved"
    )


def test_a_machine_without_a_customer_leads_with_its_court():
    alone = MachineOutcome(1, "S6 - Sân tennis", None, "BONBON", (), "interrupted")

    assert format_summary([alone], date(2026, 12, 11)).text == (
        "**S6** · Máy 1 · BONBON\n⏹ đã dừng"
    )
