"""Read the quota: ``court-booker quota [--instance N] [--evening]``, ``court-booker evening``.

The machine's app reads its history page once, back to the month of the day the next run books
(:func:`court_booker.schedule.next_start` + 2 days), and each utility the account plays that
month is reported, as a run reads it (:func:`court_booker.quota.read_quotas`); the tickets it saw
take their status in the history. It is a task on the machine's app
(:mod:`court_booker.machine_task`), as a cancel is: refused around the scheduled run and while
a run uses the machine.

``court-booker evening`` is the evening task's (:mod:`court_booker.schedule`, 21:05): on the
check machine alone, the config's first, it logs in and reads in turn each booking machine's
account, then each other customer's account not known to have used its month up for good
(:func:`evening_accounts`), with ``--evening``, which also warns when a machine's next run books
more slots than its account has left. No other MuMu is started; the app logs those accounts out
on their own machines, whose next run logs them in again. The app takes no booking from 21:00
to 06:00, so the day's cancels are in and the count is what the app checks at the opening.
"""

from __future__ import annotations

import argparse
import logging
import sqlite3
import subprocess
from collections.abc import Callable, Sequence
from datetime import date, datetime, timedelta
from datetime import time as day_time
from pathlib import Path
from typing import Any

from court_booker import credentials, history_read
from court_booker.config import DAYS_AHEAD, Config, books_on, load_config
from court_booker.credentials import CredentialStore
from court_booker.customers import CustomerBook, Release, attached, holder_of
from court_booker.engine import engine_command
from court_booker.errors import CourtBookerError, NavigationError
from court_booker.events import EventKind, Reporter
from court_booker.flow import Booker
from court_booker.history import History, connect
from court_booker.logging_setup import add_file_handler, configure_logging
from court_booker.machine_task import (
    MAX_ACCOUNTS,
    MAX_REPAIRS,
    PREPARE_SECONDS,
    Job,
    account_of,
    machine_config,
    run_task,
    task_parser,
)
from court_booker.notify import format_account_released, send_windows
from court_booker.paths import data_folder
from court_booker.quota import (
    ASKED,
    EVENING,
    MONTH_LIMIT,
    USED_UP,
    Quota,
    lock_of,
    read_quotas,
    sport_of,
)
from court_booker.schedule import next_start

logger = logging.getLogger(__name__)

ACCOUNT_SECONDS = 300.0
"""Longest time the evening gives one account: logged in, its history page read."""
EVENING_FROM = day_time(21, 0)
"""The evening read's hours begin: the app takes no booking from then to 06:00."""
EVENING_LATEST = day_time(4, 0)
"""No pass of the evening read starts from this time of the next morning on."""
EVENING_END = day_time(5, 15)
"""Every pass of the evening read ends by then, half an hour before MuMu wakes for the run."""

Run = Callable[..., "subprocess.CompletedProcess[bytes]"]


def next_play_date(now: datetime, config: Config) -> date:
    """Return the day of play the next scheduled run books."""
    return next_start(now, config.start_at).date() + timedelta(days=DAYS_AHEAD)


def main(argv: list[str]) -> int:
    """Run ``court-booker quota``; the exit codes are a run's (0 read, 1 not).

    Each ``--account`` is read in turn on the machine, its own account first; a failed one is
    reported (``quota_not_read`` with its id) and the next one read.
    """
    parser = task_parser(
        "court-booker quota",
        "Read what is left of the quota of a MuMu instance's account, in the Vinhomes app.",
    )
    parser.add_argument(
        "--evening",
        action="store_true",
        help="as the evening task: warn when the next run books more than is left",
    )
    args = parser.parse_args(argv)
    devices = machines_of(args.account)

    def work(booker: Booker, config: Config, history: History | None, report: Reporter) -> int:
        play_date = next_play_date(datetime.now(), config)
        seen = None if history is None else history.seen_on(config.mumu_index)
        moment = EVENING if args.evening else ASKED
        account = account_of(history)
        expected = None if history is None or account is None else history.known_codes(account)
        read = read_quotas(booker, play_date, moment, report, account, seen, expected)
        if read is None:
            raise NavigationError("The history page was not read whole")
        # The machine that books with the account: its next run is the one that counts.
        device = config.mumu_index if account is None else devices.get(account)
        if device is None:
            return 0
        own = machine_config(config, device)
        released = account is not None and release_locked(own, account, read, datetime.now())
        if args.evening and not released and device in machines(config):
            warn_next_run(own, read, history)
        return 0

    accounts = list(dict.fromkeys(args.account or [None]))
    jobs = [
        Job(work, account, {} if account is None else {"account_id": account})
        for account in accounts
    ]
    return run_task(args, "quota", jobs, EventKind.QUOTA_NOT_READ)


def machines_of(accounts: Sequence[str] | None) -> dict[str, int]:
    """Return the machine each of ``accounts`` is attached to; a failure leaves them unknown."""
    if not accounts:
        return {}
    try:
        found = attached(data_folder().database, credentials.default_store())
    except (sqlite3.Error, CourtBookerError, OSError) as exc:
        logger.warning("The accounts' machines could not be read: %s", exc)
        return {}
    return {account: found[account] for account in accounts if account in found}


def warn_next_run(config: Config, read: Sequence[Quota], history: History | None) -> None:
    """Tell the user when the next run of ``config`` books more slots than its sport's quota in
    ``read`` leaves for its day; a sport not read has had no ticket that month."""
    from court_booker import cli  # its helpers; it imports this module only when asked

    quota = next((one for one in read if sport_of(one.utility) == config.sport), None)
    if quota is None:
        return
    day = date.fromisoformat(quota.play_date)
    if books_on(config, day) and quota.left < len(config.slots):
        holder = None if history is None else history.holder
        cli.tell_short_quota(config, quota, quota.left, holder, config.mumu_index)


def release_locked(config: Config, account_id: str, read: Sequence[Quota], now: datetime) -> bool:
    """Take ``account_id`` off machine ``config.mumu_index`` if ``read`` locks it there.

    Locked is every booking of the machine's sport used in the month of its next run's day of
    play (:func:`court_booker.quota.lock_of`), for now or for good: the run would be refused, and
    a machine with no account does not book. A month the next run does not book in (at the
    month's end) leaves it; so does an account the machine no longer books with. It is not put
    back when the month opens again: the user chooses. A Windows notification says so, when on.
    Returns whether it was taken off; a failure only logs.
    """
    month = next_play_date(now, config).isoformat()[:7]
    quota = next(
        (one for one in read if one.month == month and sport_of(one.utility) == config.sport),
        None,
    )
    if quota is None:
        return False
    lock = lock_of({"used": quota.used, "month_limit": MONTH_LIMIT, "pending": quota.pending})
    if lock is None:
        return False
    database, store = data_folder().database, credentials.default_store()
    try:
        holder = holder_of(database, store, account_id)
        if attached(database, store).get(account_id) != config.mumu_index:
            return False
        why = Release(
            account_id=account_id,
            customer="" if holder is None else holder.customer,
            account="" if holder is None else holder.account,
            utility=quota.utility,
            month=month,
            lock=lock,
            at=now,
        )
        db = connect(database)
        try:
            CustomerBook(db, store).release(config.mumu_index, why)
        finally:
            db.close()
    except (sqlite3.Error, CourtBookerError, OSError) as exc:
        logger.warning("The locked account was not taken off MuMu %d: %s", config.mumu_index, exc)
        return False
    name = None if holder is None else f"{holder.customer} · {holder.account}"
    logger.warning(
        "Every %s booking of %s used (%s): account %s taken off MuMu %d",
        quota.utility,
        month,
        lock,
        name or account_id,
        config.mumu_index,
    )
    if config.windows_notification:
        try:
            title, body = format_account_released(
                utility=quota.utility,
                month=month,
                limit=MONTH_LIMIT,
                lock=lock,
                account=name,
                language=config.notification_language,
                instance=config.mumu_index,
                sport=config.sport,
            )
            send_windows(title, body)
        except Exception:  # reporting never costs anything
            logger.warning("Windows notification not shown", exc_info=True)
    return True


def machines(config: Config) -> list[int]:
    """Return the MuMu instances that book: the config's own, then each ``[[instances]]`` one."""
    found = [config.mumu_index]
    for table in config.instances:
        index = table.get("mumu_index")
        if isinstance(index, int) and index not in found:
            found.append(index)
    return found


def used_up(readings: Sequence[dict[str, Any]], month: str) -> bool:
    """Return whether every utility read of ``month`` has no booking left for good.

    That is all of its bookings used and none of them pending, as one may still be cancelled
    (:func:`court_booker.quota.settled`): the evening reads the account until then. Unread, or
    read before ``pending`` was recorded, it is not used up.
    """
    of_month = [reading for reading in readings if reading["month"] == month]
    return bool(of_month) and all(lock_of(reading) == USED_UP for reading in of_month)


def evening_accounts(
    config: Config, database: Path, store: CredentialStore, month: str
) -> list[str]:
    """Return the accounts the evening reads, in turn: each booking machine's, in the machines'
    order, then each other one with a saved login not known to have used ``month`` up for good
    (:func:`used_up`)."""
    db = connect(database)
    try:
        customers = CustomerBook(db, store).customers()
        readings = history_read.quota_readings(db, month)
    finally:
        db.close()
    booking = machines(config)
    accounts = [
        account
        for customer in customers
        for account in customer.accounts
        if account.phone is not None
    ]
    place = {index: order for order, index in enumerate(booking)}
    ours = sorted(
        (account for account in accounts if account.device in place),
        key=lambda account: place[account.device or 0],
    )
    for index in booking:
        if all(account.device != index for account in ours):
            logger.warning("MuMu %d has no account chosen: not read", index)
    others = [
        account
        for account in accounts
        if account.device not in booking and not used_up(readings.get(account.id, []), month)
    ]
    return [account.id for account in [*ours, *others]]


def evening_hours(now: datetime) -> tuple[datetime, datetime] | None:
    """Return by when the evening read's last pass starts and by when every pass ends, if
    ``now`` is within its hours: from :data:`EVENING_FROM` to :data:`EVENING_LATEST`.

    A start missed at 21:05 (the PC off) runs once the PC is on, but not in the morning or the
    day: the run is near, and the next evening reads anyway.
    """
    if now.time() >= EVENING_FROM:
        morning = now.date() + timedelta(days=1)
    elif now.time() < EVENING_LATEST:
        morning = now.date()
    else:
        return None
    return datetime.combine(morning, EVENING_LATEST), datetime.combine(morning, EVENING_END)


def backup_machine(config: Config) -> int | None:
    """Return the machine that reads in place of the check machine: the second that books."""
    booking = machines(config)
    return booking[1] if len(booking) > 1 else None


def not_read(accounts: Sequence[str], since: str) -> list[str] | None:
    """Return the ``accounts`` no ``quota_read`` names since ``since`` (an event's time), the
    last one of each a ``quota_not_read`` or none; ``None`` when that cannot be told."""
    try:
        db = connect(data_folder().database)
        try:
            outcomes = history_read.task_outcomes(
                db, since, EventKind.QUOTA_READ, EventKind.QUOTA_NOT_READ, "account_id"
            )
        finally:
            db.close()
    except (sqlite3.Error, OSError) as exc:
        logger.warning("What the evening read could not be told: %s", exc)
        return None
    return [account for account in accounts if outcomes.get(account, ("",))[0] != "done"]


def evening(argv: list[str], run: Run = subprocess.run, engine: Sequence[str] | None = None) -> int:
    """Run ``court-booker evening``: read the accounts on the check machine; 0 when all were
    read.

    Each account not read is read again, once more on the check machine (MuMu brought back
    first), then on the second booking machine (:func:`backup_machine`), as long as the hours
    allow (:func:`evening_hours`).
    """
    parser = argparse.ArgumentParser(
        prog="court-booker evening",
        description="Read the quota of every machine's account and of the customers' accounts"
        " not used up for good, one after another on the first machine; read again those not"
        " read.",
    )
    parser.add_argument(
        "--config", default="config.toml", help="config file (default: %(default)s)"
    )
    parser.add_argument(
        "--any-time",
        action="store_true",
        help="read whatever the time, as by hand (the task reads from 21:00 to 04:00 only)",
    )
    parser.add_argument("-v", "--verbose", action="store_true", help="show debug output")
    args = parser.parse_args(argv)
    configure_logging(verbose=args.verbose)
    path = Path(args.config).resolve()
    try:
        config = load_config(path)
    except CourtBookerError as exc:
        logger.error("%s", exc)
        return 1
    if config.log_dir:
        logger.debug(
            "Logging to %s", add_file_handler(path.parent / config.log_dir, suffix="-evening")
        )
    now = datetime.now()
    hours = evening_hours(now)
    if hours is None and not args.any_time:
        logger.warning(
            "Too late for the evening read (%s); the next one is at 21:05", f"{now:%H:%M}"
        )
        return 0
    latest, end = hours or (now + timedelta(hours=7), now + timedelta(hours=8))
    month = next_play_date(now, config).isoformat()[:7]
    try:
        accounts = evening_accounts(
            config, data_folder().database, credentials.default_store(), month
        )
    except (sqlite3.Error, CourtBookerError, OSError) as exc:
        logger.warning("The customers' accounts could not be read: %s", exc)
        accounts = []  # the check machine's own account alone, as it is logged in
    if len(accounts) > MAX_ACCOUNTS:
        logger.warning("%d accounts to read: the first %d only", len(accounts), MAX_ACCOUNTS)
        accounts = accounts[:MAX_ACCOUNTS]
    base = [*(engine or engine_command(windowless=True)), "quota", "--config", str(path)]
    base.append("--evening")
    if args.verbose:
        base.append("--verbose")
    since = datetime.now().isoformat(timespec="seconds")
    left = accounts
    backup = backup_machine(config)
    for attempt, instance in enumerate([None, None, *([] if backup is None else [backup])]):
        if attempt:
            if not accounts or not left:
                break
            if datetime.now() >= latest:
                logger.warning("Too late to read again: %d account(s) not read", len(left))
                break
        machine = config.mumu_index if instance is None else instance
        verb = "Reading again" if attempt else "Reading"
        logger.info("%s %d account(s) on MuMu %d", verb, len(left) or 1, machine)
        command = [*base, *([] if instance is None else ["--instance", str(instance)])]
        for account in left:
            command += ["--account", account]
        code = read_pass(command, len(left), end, run)
        if not accounts:
            if code:
                logger.warning("Quota not read (exit code %s)", code)
            return 1 if code else 0
        found = not_read(accounts, since)
        left = (left if code else []) if found is None else found
    if left:
        logger.warning("Quota not read of %d account(s): %s", len(left), ", ".join(left))
        return 1
    logger.info("Quota read")
    return 0


def read_pass(command: list[str], accounts: int, end: datetime, run: Run) -> int | None:
    """Run one ``quota`` command of the evening for ``accounts`` accounts, until ``end`` at
    the latest; return its exit code, ``None`` when it did not end."""
    # MuMu brought up, and back up to MAX_REPAIRS times, besides each account's read.
    timeout = PREPARE_SECONDS * (1 + MAX_REPAIRS) + ACCOUNT_SECONDS * max(1, accounts)
    timeout = min(timeout, (end - datetime.now()).total_seconds())
    if timeout <= 0:
        return None
    try:
        return run(command, stdout=subprocess.DEVNULL, timeout=timeout).returncode
    except (OSError, subprocess.TimeoutExpired) as exc:
        logger.warning("Quota not read: %s", exc)
        return None
