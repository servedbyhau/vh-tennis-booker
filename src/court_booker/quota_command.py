"""Read the quota: ``court-booker quota [--instance N] [--evening]``, ``court-booker evening``.

The machine's app reads its history page once, back to the month of the day the next run books
(:func:`court_booker.schedule.next_start` + 2 days), and each utility the account plays that
month is reported, as a run reads it (:func:`court_booker.quota.read_quotas`); the tickets it saw
take their status in the history. It is a task on the machine's app
(:mod:`court_booker.machine_task`), as a cancel is: refused around the scheduled run and while
a run uses the machine.

``court-booker evening`` is the evening task's (:mod:`court_booker.schedule`, 21:05): it reads
each machine in turn, a process each, with ``--evening``, which also warns when the next run
books more slots than its account has left. The app takes no booking from 21:00 to 06:00, so
the day's cancels are in and the count is what the app checks at the opening.
"""

from __future__ import annotations

import argparse
import logging
import subprocess
from collections.abc import Callable, Sequence
from datetime import date, datetime, timedelta
from pathlib import Path

from court_booker.config import DAYS_AHEAD, Config, books_on, load_config
from court_booker.engine import engine_command
from court_booker.errors import CourtBookerError, NavigationError
from court_booker.events import EventKind, Reporter
from court_booker.flow import Booker
from court_booker.history import History
from court_booker.logging_setup import add_file_handler, configure_logging
from court_booker.machine_task import Job, account_of, run_task, task_parser
from court_booker.quota import ASKED, EVENING, Quota, read_quotas
from court_booker.schedule import next_start

logger = logging.getLogger(__name__)

MACHINE_SECONDS = 600.0
"""Longest time the evening gives one machine: MuMu started, the app ready, the page read."""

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

    def work(booker: Booker, config: Config, history: History | None, report: Reporter) -> int:
        play_date = next_play_date(datetime.now(), config)
        seen = None if history is None else history.seen_on(config.mumu_index)
        moment = EVENING if args.evening else ASKED
        read = read_quotas(booker, play_date, moment, report, account_of(history), seen)
        if read is None:
            raise NavigationError("The history page was not read back far enough")
        if args.evening:
            warn_next_run(config, read[0], history)
        return 0

    accounts = list(dict.fromkeys(args.account or [None]))
    jobs = [
        Job(work, account, {} if account is None else {"account_id": account})
        for account in accounts
    ]
    return run_task(args, "quota", jobs, EventKind.QUOTA_NOT_READ)


def warn_next_run(config: Config, quota: Quota, history: History | None) -> None:
    """Tell the user when the next run books more slots than ``quota`` leaves for its day."""
    from court_booker import cli  # its helpers; it imports this module only when asked

    day = date.fromisoformat(quota.play_date)
    if books_on(config, day) and quota.left < len(config.slots):
        holder = None if history is None else history.holder
        cli.tell_short_quota(config, quota, quota.left, holder, config.mumu_index)


def machines(config: Config) -> list[int]:
    """Return the MuMu instances that book: the config's own, then each ``[[instances]]`` one."""
    found = [config.mumu_index]
    for table in config.instances:
        index = table.get("mumu_index")
        if isinstance(index, int) and index not in found:
            found.append(index)
    return found


def evening(argv: list[str], run: Run = subprocess.run, engine: Sequence[str] | None = None) -> int:
    """Run ``court-booker evening``: read each machine's quota in turn; 0 when all were read."""
    parser = argparse.ArgumentParser(
        prog="court-booker evening",
        description="Read the quota of every machine's account, one after another.",
    )
    parser.add_argument(
        "--config", default="config.toml", help="config file (default: %(default)s)"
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
    failed = 0
    for index in machines(config):
        command = [*(engine or engine_command(windowless=True)), "quota", "--config", str(path)]
        command.append("--evening")
        if index != config.mumu_index:
            command += ["--instance", str(index)]
        if args.verbose:
            command.append("--verbose")
        try:
            code = run(command, stdout=subprocess.DEVNULL, timeout=MACHINE_SECONDS).returncode
        except (OSError, subprocess.TimeoutExpired) as exc:
            logger.warning("MuMu %d: quota not read: %s", index, exc)
            failed += 1
            continue
        if code:
            logger.warning("MuMu %d: quota not read (exit code %d)", index, code)
            failed += 1
        else:
            logger.info("MuMu %d: quota read", index)
    return 1 if failed else 0
