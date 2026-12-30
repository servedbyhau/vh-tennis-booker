"""A task on one machine's app, outside any run: ``court-booker cancel`` and ``court-booker quota``.

Each is a task of its own, like auto setup: no run in the history, its steps in the activity
log, refused from half an hour before the scheduled run's wake time to the end of its quiet
time and stopped between two jobs once that begins, the machine's run lock held while it drives
the app. It brings MuMu, the driver and the app up as a run does (repairs included), checks the
account, does its work, then puts MuMu back as it was: shut again if the task started it.

The app starts them all on the check machine, the config's first: with ``--account`` it logs in
any customer's account there (the app logs it out on its own machine or phone), and the
machine's own account again once done, so the user never needs another machine started. A task
is a list of jobs, such as the quota of several accounts or tickets to cancel, done in one go:
the machine's own account first, then each other one's in turn, a job that fails told and the
next one done.
"""

from __future__ import annotations

import argparse
import logging
import sqlite3
from collections.abc import Sequence
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Callable

from court_booker import credentials
from court_booker.config import Config, load_config
from court_booker.credentials import CredentialStore
from court_booker.customers import holder_of, holder_on
from court_booker.errors import (
    CourtBookerError,
    DeviceError,
    DeviceNotRespondingError,
    RequestError,
)
from court_booker.events import EventKind, LogSink, MultiSink, Reporter
from court_booker.flow import Booker
from court_booker.history import History, Holder, close_history, open_history
from court_booker.lock import RunLock, check_task_time, task_window
from court_booker.logging_setup import add_file_handler, configure_logging
from court_booker.paths import DataFolder, data_folder
from court_booker.ready import AUTO_DRIVER, Supervisor
from court_booker.refusals import saved_refusals

logger = logging.getLogger(__name__)

PREPARE_SECONDS = 180.0
"""Longest time to bring MuMu, the driver and the app up, repairs included."""
MAX_ACCOUNTS = 50
"""The most accounts one task logs in, about a minute each."""
MAX_REPAIRS = 2
"""The most times one task brings MuMu back after it stopped answering in a job."""
STOPPED = "Stopped by the user"
"""The reason of each job left when the user stopped the task (:attr:`DataFolder.task_stop`)."""
MORNING = "Stopped before the scheduled run"
"""The reason of each job left when the task reached the scheduled run's window
(:func:`~court_booker.lock.task_window`): another account logged in then could log a booking
machine out after its run logged it in."""

Work = Callable[[Booker, Config, "History | None", Reporter], int]
"""What a job does once the app is ready with its account; returns the exit code."""


@dataclass(frozen=True)
class Job:
    """One piece of a task: its work, and the account the app must be logged in with for it."""

    work: Work
    account: str | None = None
    """The id of the customer account to log in; ``None`` for the machine's own."""
    fields: dict[str, Any] = field(default_factory=dict)
    """What the event of its failure names besides the reason, such as the ticket's code."""


@dataclass(frozen=True)
class _Step:
    """A job with whose account it is (``None`` when not known) and the login to use."""

    job: Job
    holder: Holder | None
    key: credentials.Key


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
    """Return the parser of a task, with ``--config``, ``--instance``, ``--account`` and
    ``--verbose``."""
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
        action="append",
        help=(
            "a customer account to log in for the task, by its id; the machine's own account "
            "is logged in again after"
        ),
    )
    parser.add_argument("-v", "--verbose", action="store_true", help="show debug output")
    return parser


def run_task(args: argparse.Namespace, task: str, jobs: Sequence[Job], failed: EventKind) -> int:
    """Run ``jobs`` as ``task`` on the machine of ``args``; return the exit code.

    A job that fails is logged and reported as ``failed`` with its fields and the reason, and
    so is each job left when the task stops. The exit codes are a run's (0 done, 1 not,
    2 refused, 3 device, 4 app, 5 busy); for several jobs, 1 when one failed.
    """
    from court_booker import cli  # its helpers; it imports this module only when asked

    configure_logging(verbose=args.verbose)
    report = Reporter(LogSink())
    history: History | None = None
    frozen = False
    pending = list(jobs)
    try:
        config = machine_config(load_config(args.config), args.instance)
        if config.log_dir:
            folder = Path(args.config).resolve().parent / config.log_dir
            suffix = "" if args.instance is None else f"-mumu{config.mumu_index}"
            logger.debug("Logging to %s", add_file_handler(folder, suffix=suffix))
        history = open_history(data_folder().database)
        if history is not None:
            report = Reporter(MultiSink(LogSink(), history))
        check_task_time(datetime.now(), config.wake_at, config.start_at, task)
        code = on_machine(args, config, history, report, task, pending, failed)
    except KeyboardInterrupt:
        logger.warning("Interrupted")
        code = cli.EXIT_INTERRUPTED
    except CourtBookerError as exc:
        logger.error("%s", exc)
        for job in pending:
            report(failed, **job.fields, reason=str(exc))
        code = cli.exit_code(exc)
        frozen = isinstance(exc, DeviceNotRespondingError)
    except Exception as exc:  # the task must still log and report
        logger.exception("Unexpected error")
        for job in pending:
            report(failed, **job.fields, reason=repr(exc))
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
    pending: list[Job],
    failed: EventKind,
) -> int:
    """Take the machine's lock, bring its app up, do the jobs, and put MuMu back as it was.

    Each job is done with its account logged in (:meth:`Booker.switch_account` from the second
    account on), and taken off ``pending`` once done or reported failed. The user may stop the
    task between two jobs (:attr:`~court_booker.paths.DataFolder.task_stop`): the jobs left are
    reported failed, :data:`STOPPED`; so they are, :data:`MORNING`, once the scheduled run's
    window begins (:func:`~court_booker.lock.task_window`). A failure the device
    can go on after is the job's alone; any other stops the task, the jobs left in ``pending``.
    The machine's own account is logged in again once a customer's was, done or not
    (:func:`log_in_own`); a machine without one stays logged in with the last.
    """
    from court_booker import cli

    folder = data_folder()
    path = folder.lock if args.instance is None else folder.instance_lock(config.mumu_index)
    store = credentials.default_store()
    lock = RunLock(path, report)
    lock.acquire(task)
    supervisor: Supervisor | None = None
    booker: Booker | None = None
    broken = False  # the device failed the last job: MuMu is brought back first
    lost = False  # MuMu could not be brought back
    others = False
    started_here = False
    try:
        steps = plan(pending, config, store)
        others = any(step.key != config.mumu_index for step in steps)
        supervisor = Supervisor(config, AUTO_DRIVER, report)
        started_here = _mumu_off(config)
        current: credentials.Key | None = None
        errors: list[CourtBookerError] = []
        repairs = 0
        _unlink(folder.task_stop)  # one left by a task before asks this one nothing
        for step in steps:
            reason = _stop_reason(folder, config)
            if reason is not None:
                logger.warning("%s: %d job(s) left undone", reason, len(pending))
                for job in list(pending):
                    report(failed, **job.fields, reason=reason)
                    pending.remove(job)
                    errors.append(RequestError(reason))
                break
            if history is not None:
                history.holder = step.holder
            retried = False
            while True:
                repairing = False  # Supervisor.prepare repairs until its deadline itself
                try:
                    if booker is None:
                        booker = Booker(
                            supervisor.device,
                            config,
                            report,
                            login_for=login(store, step.key),
                            account_seen=lambda: (
                                None if history is None else history.last_account(config.mumu_index)
                            ),
                            refusals=saved_refusals(folder.database, store, config),
                        )
                        repairing = True
                        supervisor.prepare(booker, _deadline())
                    elif broken:  # MuMu, ADB, the driver and the app brought back first
                        booker.use_login(login(store, step.key))
                        repairing = True
                        supervisor.prepare(booker, _deadline())
                    elif step.key != current:
                        booker.switch_account(login(store, step.key))
                    repairing = False
                    broken = False
                    current = step.key
                    step.job.work(booker, config, history, report)
                except CourtBookerError as exc:
                    if not _usable(supervisor.device):
                        raise
                    current = None  # the app may show anything now: the next job logs in again
                    broken = isinstance(exc, DeviceError)
                    if broken and repairing:  # MuMu could not be brought back: no use going on
                        lost = True
                        raise
                    # The device failed the job, not the job itself: it is done again once.
                    if broken and not repairing and not retried and repairs < MAX_REPAIRS:
                        repairs += 1
                        retried = True
                        logger.warning("MuMu stopped answering (%s): bringing it back", exc)
                        continue
                    logger.error("%s", exc)
                    report(failed, **step.job.fields, reason=str(exc))
                    errors.append(exc)
                break
            pending.remove(step.job)
        if not errors:
            return cli.EXIT_OK
        return cli.exit_code(errors[0]) if len(steps) == 1 else cli.EXIT_ROUND_FAILED
    finally:
        device = None if supervisor is None else supervisor.device
        if (
            others
            and booker is not None
            and supervisor is not None
            and _usable(device)
            and not lost
        ):
            if store.read(config.mumu_index) is None:
                # It books nothing without an account of its own (cli.idle_machines).
                logger.info(
                    "MuMu %d has no account of its own: the last one stays logged in",
                    config.mumu_index,
                )
            else:
                log_in_own(booker, config, store, supervisor if broken else None)
        hung = device is not None and device.hung
        if device is not None and _usable(device):
            cli.close_device(device)
        # MuMu goes back as it was; MuMuManager does not shut a frozen instance down.
        if started_here and not hung:
            cli.close_emulator(config)
        _unlink(folder.task_stop)
        lock.release()


def _stop_reason(folder: DataFolder, config: Config) -> str | None:
    """Return why the task takes no next job: the user stopped it (:data:`STOPPED`) or the
    scheduled run's window began (:data:`MORNING`); ``None`` to go on."""
    if folder.task_stop.exists():
        return STOPPED
    if task_window(datetime.now(), config.wake_at, config.start_at) is not None:
        return MORNING
    return None


def plan(jobs: Sequence[Job], config: Config, store: CredentialStore) -> list[_Step]:
    """Return ``jobs`` in the order they are done, each with its account and login.

    The machine's own account's first, as the app is most likely logged in with it, then each
    other account's in the order first named, its jobs together. Raises
    :class:`RequestError` for more than :data:`MAX_ACCOUNTS` accounts and for an account
    without a saved login. A machine without a login of its own reads and cancels for the
    customers all the same: it stays logged in with the last one, and books nothing.
    """
    database = data_folder().database
    named = list(dict.fromkeys(job.account for job in jobs if job.account is not None))
    if len(named) > MAX_ACCOUNTS:
        raise RequestError(f"{len(named)} accounts asked; {MAX_ACCOUNTS} at most in one task")
    own: Holder | None = None
    try:
        own = holder_on(database, store, config.mumu_index)
    except Exception as exc:  # as a run: the machine's own jobs go on without knowing whose
        logger.warning("Whose account MuMu %d books with is not known: %s", config.mumu_index, exc)
    try:
        holders = {account: holder_of(database, store, account) for account in named}
    except (sqlite3.Error, CourtBookerError, OSError) as exc:
        raise RequestError(f"The customers' accounts could not be read: {exc}") from exc
    missing = [account for account, holder in holders.items() if holder is None]
    if missing:
        raise RequestError(f"Account {missing[0]} has no saved login")
    own_id = None if own is None else own.account_id
    ours = [job for job in jobs if job.account is None or job.account == own_id]
    theirs = [job for job in jobs if job.account is not None and job.account != own_id]
    steps = [_Step(job, own, config.mumu_index) for job in ours]
    for account in named:
        holder = holders[account]
        mine = [job for job in theirs if job.account == account]
        if holder is None or not mine:  # the machine's own, or none
            continue
        logger.info("Logging in %s (%s) for the task", holder.account, holder.customer)
        steps += [_Step(job, holder, account) for job in mine]
    return steps


def log_in_own(
    booker: Booker, config: Config, store: CredentialStore, repair: Supervisor | None = None
) -> None:
    """Log the machine's own account in again, through ``repair`` when the device failed last;
    a failure only logs.

    The task's outcome stands, and the next run reads the account and changes it
    (:meth:`Booker.check_account`); the account check the task recorded keeps that run from
    taking the other account for the machine's own.
    """
    logger.info("Logging MuMu %d's own account in again", config.mumu_index)
    try:
        if repair is None:
            booker.switch_account(login(store, config.mumu_index))
        else:
            booker.use_login(login(store, config.mumu_index))
            repair.prepare(booker, _deadline())
    except Exception:  # any failure: the task's own outcome must still be reported
        logger.error(
            "MuMu %d is left with another account logged in; its next run logs its own in",
            config.mumu_index,
            exc_info=True,
        )


def login(store: CredentialStore, key: credentials.Key) -> Callable[[], credentials.Login | None]:
    """Return what reads the saved login of ``key`` when the app needs it."""
    return lambda: store.read(key)


def _deadline() -> datetime:
    """Return when MuMu, the driver and the app must be up, from now."""
    return datetime.now() + timedelta(seconds=PREPARE_SECONDS)


def account_of(history: History | None) -> str | None:
    """Return the id of the account the task's app is logged in with, if one is chosen."""
    holder = None if history is None else history.holder
    return None if holder is None else holder.account_id


def _unlink(path: Path) -> None:
    """Delete ``path`` if it is there; a failure only logs."""
    try:
        path.unlink(missing_ok=True)
    except OSError:
        logger.warning("Could not delete %s", path, exc_info=True)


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
