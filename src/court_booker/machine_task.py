"""A task on one machine's app, outside any run: ``court-booker cancel`` and ``court-booker quota``.

Each is a task of its own, like auto setup: no run in the history, its steps in the activity
log, refused in the scheduled run's quiet time, the machine's run lock held while it drives the
app. It brings MuMu, the driver and the app up as a run does (repairs included), checks the
account, does its work, then puts MuMu back as it was: shut again if the task started it.

The app starts them all on the check machine, the config's first: with ``--account`` it logs in
any customer's account there (the app logs it out on its own machine or phone), and the
machine's own account again once done, so the user never needs another machine started.
"""

from __future__ import annotations

import argparse
import logging
import sqlite3
from dataclasses import replace
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Callable

from court_booker import credentials
from court_booker.config import Config, load_config
from court_booker.credentials import CredentialStore
from court_booker.customers import holder_of, holder_on
from court_booker.errors import CourtBookerError, DeviceNotRespondingError, RequestError
from court_booker.events import EventKind, LogSink, MultiSink, Reporter
from court_booker.flow import Booker
from court_booker.history import History, Holder, close_history, open_history
from court_booker.lock import RunLock, check_quiet_time
from court_booker.logging_setup import add_file_handler, configure_logging
from court_booker.paths import data_folder
from court_booker.ready import AUTO_DRIVER, Supervisor

logger = logging.getLogger(__name__)

PREPARE_SECONDS = 180.0
"""Longest time to bring MuMu, the driver and the app up, repairs included."""

Work = Callable[[Booker, Config, "History | None", Reporter], int]
"""What a task does once the app is ready; returns the exit code."""


def machine_config(config: Config, index: int | None) -> Config:
    """Return the settings of MuMu instance ``index``: its ``[[instances]]`` entry's, if any.

    A machine switched off in the Setup still has its account and tickets, so it is driven
    with the first machine's settings then; a task on the app needs no court.
    """
    if index is None or index == config.mumu_index:
        return config
    from court_booker.cli import select_instance  # the command line imports this module

    if any(table.get("mumu_index") == index for table in config.instances):
        return select_instance(config, index)
    return replace(config, mumu_index=index, instances=[])


def task_parser(prog: str, description: str) -> argparse.ArgumentParser:
    """Return the parser of a task, with ``--config``, ``--instance`` and ``--verbose``."""
    parser = argparse.ArgumentParser(prog=prog, description=description)
    parser.add_argument(
        "--config", default="config.toml", help="config file (default: %(default)s)"
    )
    parser.add_argument(
        "--instance",
        type=int,
        metavar="N",
        help="the MuMu instance whose app it uses (default: the config's first)",
    )
    parser.add_argument(
        "--account",
        metavar="ID",
        help=(
            "a customer account to log in for the task, by its id; the machine's own account "
            "is logged in again after"
        ),
    )
    parser.add_argument("-v", "--verbose", action="store_true", help="show debug output")
    return parser


def run_task(
    args: argparse.Namespace,
    task: str,
    work: Work,
    failed: EventKind,
    fields: dict[str, Any] | None = None,
) -> int:
    """Run ``work`` as ``task`` on the machine of ``args``; return the exit code.

    A failure is logged and reported as ``failed`` with ``fields`` and its reason; the exit
    codes are a run's (0 done, 1 not, 2 refused, 3 device, 4 app, 5 busy).
    """
    from court_booker import cli  # its helpers; it imports this module only when asked

    configure_logging(verbose=args.verbose)
    report = Reporter(LogSink())
    history: History | None = None
    frozen = False
    try:
        config = machine_config(load_config(args.config), args.instance)
        if config.log_dir:
            folder = Path(args.config).resolve().parent / config.log_dir
            suffix = "" if args.instance is None else f"-mumu{config.mumu_index}"
            logger.debug("Logging to %s", add_file_handler(folder, suffix=suffix))
        history = open_history(data_folder().database)
        if history is not None:
            report = Reporter(MultiSink(LogSink(), history))
        check_quiet_time(datetime.now(), config.wake_at, config.start_at, task)
        code = on_machine(args, config, history, report, task, work)
    except KeyboardInterrupt:
        logger.warning("Interrupted")
        code = cli.EXIT_INTERRUPTED
    except CourtBookerError as exc:
        logger.error("%s", exc)
        report(failed, **(fields or {}), reason=str(exc))
        code = cli.exit_code(exc)
        frozen = isinstance(exc, DeviceNotRespondingError)
    except Exception as exc:  # the task must still log and report
        logger.exception("Unexpected error")
        report(failed, **(fields or {}), reason=repr(exc))
        code = cli.EXIT_ROUND_FAILED
    if history is not None:
        close_history(history)
    if frozen:  # a thread still waits on the device and could hold the exit
        cli.end_process(code)
    return code


def on_machine(
    args: argparse.Namespace,
    config: Config,
    history: History | None,
    report: Reporter,
    task: str,
    work: Work,
) -> int:
    """Take the machine's lock, bring its app up, run ``work``, and put MuMu back as it was.

    With ``--account`` another account than the machine's own is logged in first, and the
    machine's own once the work is over, done or not (:func:`log_in_own`).
    """
    from court_booker import cli

    folder = data_folder()
    path = folder.lock if args.instance is None else folder.instance_lock(config.mumu_index)
    store = credentials.default_store()
    lock = RunLock(path, report)
    lock.acquire(task)
    supervisor: Supervisor | None = None
    booker: Booker | None = None
    guest: Holder | None = None
    started_here = False
    try:
        guest = guest_account(args.account, config, store)
        if history is not None:
            if guest is None:
                cli.note_holder(history, config.mumu_index)
            else:
                history.set_holder(guest)
        login_key: credentials.Key = config.mumu_index if guest is None else guest.account_id
        supervisor = Supervisor(config, AUTO_DRIVER, report)
        started_here = _mumu_off(config)
        booker = Booker(
            supervisor.device,
            config,
            report,
            login_for=lambda: store.read(login_key),
            account_seen=lambda: (
                None if history is None else history.last_account(config.mumu_index)
            ),
        )
        supervisor.prepare(booker, datetime.now() + timedelta(seconds=PREPARE_SECONDS))
        return work(booker, config, history, report)
    finally:
        device = None if supervisor is None else supervisor.device
        if guest is not None and booker is not None and _usable(device):
            log_in_own(booker, config, store)
        hung = device is not None and device.hung
        if device is not None and _usable(device):
            cli.close_device(device)
        # MuMu goes back as it was; MuMuManager does not shut a frozen instance down.
        if started_here and not hung:
            cli.close_emulator(config)
        lock.release()


def guest_account(account_id: str | None, config: Config, store: CredentialStore) -> Holder | None:
    """Return the account ``--account`` names, ``None`` without one or for the machine's own.

    Raises :class:`RequestError` when that account has no saved login, or when the machine has
    none of its own to log in again after: it would stay logged in with a customer's account,
    and its next run would book with it.
    """
    if account_id is None:
        return None
    database = data_folder().database
    try:
        guest = holder_of(database, store, account_id)
        own = holder_on(database, store, config.mumu_index)
    except sqlite3.Error as exc:
        raise RequestError(f"The customers' accounts could not be read: {exc}") from exc
    if guest is None:
        raise RequestError(f"Account {account_id} has no saved login")
    if own is not None and own.account_id == account_id:
        return None
    if store.read(config.mumu_index) is None:
        raise RequestError(
            f"MuMu {config.mumu_index} has no saved login of its own to log in again after"
        )
    logger.info("Logging in %s (%s) for the task", guest.account, guest.customer)
    return guest


def log_in_own(booker: Booker, config: Config, store: CredentialStore) -> None:
    """Log the machine's own account in again; a failure only logs.

    The task's outcome stands, and the next run reads the account and changes it
    (:meth:`Booker.check_account`); the account check the task recorded keeps that run from
    taking the other account for the machine's own.
    """
    logger.info("Logging MuMu %d's own account in again", config.mumu_index)
    try:
        booker.switch_account(lambda: store.read(config.mumu_index))
    except Exception:  # any failure: the task's own outcome must still be reported
        logger.error(
            "MuMu %d is left with another account logged in; its next run logs its own in",
            config.mumu_index,
            exc_info=True,
        )


def account_of(history: History | None) -> str | None:
    """Return the id of the account the task's app is logged in with, if one is chosen."""
    holder = None if history is None else history.holder
    return None if holder is None else holder.account_id


def _usable(device: Any) -> bool:
    """Return whether ``device`` is connected and answers, so it can be driven or closed."""
    return device is not None and device.connected and not device.hung


def _mumu_off(config: Config) -> bool:
    """Return whether the machine's MuMu is off, so the task closes it again once done."""
    if not config.mumu_manager:
        return False
    from court_booker.emulator import MuMu
    from court_booker.ready import find_manager

    try:
        return not MuMu(find_manager(config.mumu_manager), config.mumu_index).is_process_started()
    except CourtBookerError:
        return False
