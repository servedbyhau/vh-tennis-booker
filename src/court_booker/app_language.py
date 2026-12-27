"""The languages the Vinhomes app shows, and how each one labels its screens.

The app shows Vietnamese or English, as set in the app. Both lay out every screen the same
way; only the labels and the calendar's day labels differ. The court names and the booked
date and time on the confirmation page and the ticket read the same in both (2026-10-20), so
they are not part of a language. Kept free of device access for unit tests.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, replace
from datetime import date

from court_booker.config import SPORTS, ConfigError, Labels
from court_booker.geometry import month_index

ENGLISH_LABELS = Labels(  # read from the app in English on 2026-10-20
    home="Utilities",
    utility="Tennis",
    continue_="Next",
    confirm="Confirm",
    confirm_page="Confirm registration",
    prev_month="Previous month",  # not shown: the month buttons have no label in either language
    next_month="Next month",
    pick_date="Select expected date of use",  # read on 2026-10-30
    agree="I have read",  # the caption reads "I have read, understood, and agree to "
    fully_booked="Full",
    venue_list="Select subdivision",  # read on 2026-10-23
    court_list="Select place/service",
    residents="Number of residents",
    notice="Notification",
    quota_full="registration quota",  # "The apartment has reached the allowed utility ..."
    booked_time="Schedule time",
    booked_place="Place/service",
    ticket="Booking details",
    processing="Processing",
    registered="Registered",
    login="Login",  # read on 2026-11-18
    dont_show_again="Don't show again",  # not seen: the popup was read in Vietnamese only
    home_tab="Home",  # these four read on 2026-11-22
    account_tab="Account",
    log_out="Log out",
    log_out_yes="Agree",
    cancel_ticket="Cancel utility",  # not seen: a ticket was cancelled in Vietnamese only
    cancel_question="cancel",
)
"""The English labels. The Vietnamese ones are the config's ``[labels]``."""

ENGLISH_SPORTS = {  # read on 2026-10-27
    "tennis": "Tennis",
    "multi": "Multi Purpose Yard",
    "volleyball": "Volleyball",
    "table-tennis": "Pingpong",
    "basketball": "Basketball",
    "football": "Football",
    "pickleball": "Pickleball",
    "badminton": "Badminton",
}
"""The tiles of the sports on the utilities list in English, the keys of :data:`SPORTS`."""

ENGLISH_MONTHS = (
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
)


@dataclass(frozen=True)
class AppLanguage:
    """The labels of the app in one language, and how its calendar names a day."""

    name: str
    labels: Labels
    day_label: str
    """A calendar day's label with ``{day}``, ``{weekday}``, ``{month}`` and ``{year}`` in it,
    such as ``2, Thứ Sáu, 2 tháng 10, 2026``; the rest of it has no regex syntax."""
    months: tuple[str, ...]
    """What stands for ``{month}``, January to December."""
    session_expired: str = ""
    """Part of the notice that the old session expired, which may come over the login screen
    after "Đăng nhập" is tapped; "" where it was not seen."""
    skip: str = ""
    """The button that closes a notice over the home screen, such as the one about bills due
    (field notes); "" where none is closed."""
    wrong_login: tuple[str, ...] = ()
    """Parts of what the app answers a wrong phone number or password; a message after the login
    with none of them, such as a server error, is not kept as a refusal."""

    @property
    def any_day(self) -> str:
        """Return a regex matching the label of any calendar day."""
        return self._day_regex(r"\d{1,2}", f"(?:{self._any_month()})", r"\d{4}")

    def day_pattern(self, target: date) -> str:
        """Return a regex matching the label of ``target`` only."""
        month = re.escape(self.months[target.month - 1])
        return self._day_regex(str(target.day), month, str(target.year))

    def month_index_from_label(self, label: str) -> int | None:
        """Return the month index of the calendar day labelled ``label``, or ``None``."""
        regex = self._day_regex(r"\d{1,2}", f"(?P<month>{self._any_month()})", r"(?P<year>\d{4})")
        match = re.fullmatch(regex, label or "", re.DOTALL)
        if match is None:
            return None
        return month_index(int(match["year"]), self.months.index(match["month"]) + 1)

    def _any_month(self) -> str:
        return "|".join(re.escape(month) for month in self.months)

    def _day_regex(self, day: str, month: str, year: str) -> str:
        return self.day_label.format(day=day, weekday=".*", month=month, year=year)


def app_languages(labels: Labels, sport: str = "tennis") -> tuple[AppLanguage, ...]:
    """Return the app's languages: Vietnamese with ``labels``, the config's, then English.

    Each taps the tile of ``sport`` on the utilities list, unless ``labels`` names another
    tile.
    """
    if sport not in SPORTS:
        raise ConfigError(f"Unknown sport {sport!r}: use one of {', '.join(SPORTS)}")
    return (
        AppLanguage(
            "Vietnamese",
            replace(labels, utility=labels.utility or SPORTS[sport]),
            "{day}, {weekday}, {day} tháng {month}, {year}",
            tuple(str(month) for month in range(1, 13)),
            "Phiên đăng nhập của bạn đã hết hạn",  # read on 2026-11-11 and 2026-12-01
            "Bỏ qua",  # read on 2026-12-06
            # The notice read on 2026-12-27, the field's message on 2026-11-18.
            ("mật khẩu không đúng", "Sai mật khẩu"),
        ),
        AppLanguage(
            "English",
            replace(ENGLISH_LABELS, utility=ENGLISH_SPORTS[sport]),
            "{day}, {weekday}, {month} {day}, {year}",
            ENGLISH_MONTHS,
            "",  # not seen in English: the notice ends the login there
            "Skip",  # a guess: the notice was read in Vietnamese only
            # The field's message, and a guess at the notice (read in Vietnamese only).
            ("Wrong password", "password is incorrect"),
        ),
    )
