"""The saved logins the app refused: never typed in again until saved again.

The app locks an account after 5 wrong passwords, and a saved password goes wrong when its
owner changes it in the app. A run or a task types a login in once
(:meth:`court_booker.flow.Booker.log_in`), but the quota reads come back every evening, so a
refusal is kept: in the ``refused_logins`` table, against the account whose saved login has
the refused phone number. That login is not typed in again, by a run or a task, until the
account's login is saved again (:meth:`court_booker.customers.CustomerBook.change_account`),
and the user is told once, by a Windows notification when those are on. A login that is no
customer account's is not kept. Nothing here costs a run: a database that cannot be read tells
of no refusal, and one that cannot be written keeps none.
"""

from __future__ import annotations

import logging
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Callable

from court_booker.config import Config
from court_booker.credentials import CredentialStore, Login
from court_booker.customers import CustomerBook, holder_with
from court_booker.errors import CourtBookerError
from court_booker.history import Holder, connect
from court_booker.notify import format_login_refused, send_windows

logger = logging.getLogger(__name__)

Told = Callable[[Holder], None]
"""What tells the user of a refusal, the first time; it gets whose account it is."""


class Refusals:
    """The refusals kept in the database at ``path``; the accounts' logins are in ``store``."""

    def __init__(
        self,
        path: Path,
        store: CredentialStore,
        tell: Told | None = None,
        now: Callable[[], datetime] = datetime.now,
    ) -> None:
        self.path = path
        self.store = store
        self.tell = tell
        self.now = now

    def refused_at(self, login: Login) -> str | None:
        """Return when the app refused ``login`` (its account's saved login), local time,
        ``None`` if it did not since the login was saved; a failure only logs."""
        try:
            holder = holder_with(self.path, self.store, login.phone)
            if holder is None:
                return None
            db = connect(self.path)
            try:
                return CustomerBook(db, self.store).refusals().get(holder.account_id)
            finally:
                db.close()
        except (sqlite3.Error, CourtBookerError, OSError) as exc:
            logger.warning("Whether the app refused the saved login is not known: %s", exc)
            return None

    def record(self, login: Login) -> None:
        """Keep that the app refused ``login``; the user is told the first time. A failure
        only logs."""
        try:
            holder = holder_with(self.path, self.store, login.phone)
            if holder is None:
                logger.warning(
                    "The refused login (%s) is no customer account's: it is not kept",
                    login.masked_phone,
                )
                return
            db = connect(self.path)
            try:
                new = CustomerBook(db, self.store).refuse(holder.account_id, self.now())
            finally:
                db.close()
        except (sqlite3.Error, CourtBookerError, OSError) as exc:
            logger.warning("The refused login was not kept: %s", exc)
            return
        logger.warning(
            "The login of %s (%s) is not typed in again until it is saved again",
            holder.account,
            holder.customer,
        )
        if new and self.tell is not None:
            try:
                self.tell(holder)
            except Exception:  # reporting never costs anything
                logger.warning("The refused login was not told", exc_info=True)


def windows_teller(config: Config) -> Told | None:
    """Return what shows a Windows notification of a refusal, ``None`` when those are off."""
    if not config.windows_notification:
        return None

    def tell(holder: Holder) -> None:
        title, body = format_login_refused(
            account=f"{holder.customer} · {holder.account}",
            language=config.notification_language,
            instance=config.mumu_index,
        )
        send_windows(title, body)

    return tell


def saved_refusals(path: Path, store: CredentialStore, config: Config) -> Refusals:
    """Return the refusals of the data folder's database ``path``, told as ``config`` says."""
    return Refusals(path, store, windows_teller(config))
