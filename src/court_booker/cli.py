"""Command-line entry point."""

from __future__ import annotations

import argparse
import logging
import os
import sqlite3
import subprocess
import sys
import time
from collections.abc import Mapping, Sequence
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, NoReturn

from court_booker import __version__, credentials, device_setup, discord, history_read, schedule
from court_booker.adb import AUTO
from court_booker.clock import NtpClock, ntp_offset, resolve_start, wait_until
from court_booker.config import DAYS_AHEAD, Config, books_on, instance_config, load_config
from court_booker.customers import holder_on, without_account
from court_booker.device_setup import Check, Status, Tools, find_tools, run_checks
from court_booker.emulator import CALL_ATTEMPTS, MuMu
from court_booker.engine import engine_command
from court_booker.errors import (
    AppNotReadyError,
    CourtBookerError,
    DeviceError,
    DeviceNotRespondingError,
    EmulatorError,
    LockHeldError,
    RequestError,
)
from court_booker.events import EventKind, LogSink, MultiSink, Reporter
from court_booker.flow import Booker
from court_booker.history import History, Holder, close_history, open_history
from court_booker.lock import TAKE_OVER_AHEAD, RunLock, check_quiet_time
from court_booker.logging_setup import LOGGER_NAME, add_file_handler, configure_logging
from court_booker.notify import (
    MachineOutcome,
    SlotOutcome,
    Summary,
    format_chat_report,
    format_notification,
    format_quota_warning,
    format_summary,
    format_ticket_caption,
    send_windows,
)
from court_booker.paths import data_folder
from court_booker.power import keep_awake
from court_booker.quota import AFTER, MONTH_LIMIT, Quota, next_short, read_quota
from court_booker.ready import AUTO_DRIVER, DRIVERS, Supervisor
from court_booker.runner import RoundResult, run_booking
from court_booker.tickets import Ticket, TicketReader, Wanted, forget_expired
from court_booker.zalo import Link, read_link, send_report, send_tickets

logger = logging.getLogger(LOGGER_NAME)

EXIT_OK = 0
EXIT_ROUND_FAILED = 1
EXIT_BAD_REQUEST = 2
EXIT_DEVICE = 3
EXIT_APP_NOT_READY = 4
EXIT_BUSY = 5
EXIT_INTERRUPTED = 130

TICKETS_AFTER = timedelta(minutes=3)
"""When a timed run reads its tickets, from the start: of the 49 runs on schedule up to
2026-11-22 the last to end did at 06:01:05, the other residents have booked and left the
app, and a ticket shows as processing for a while."""
TICKETS_LATEST = timedelta(minutes=3, seconds=30)
"""How long past the start the tickets wait for a machine recorded as booking; its run may
have been killed, so they are read all the same after it."""
TICKETS_SECONDS = 90.0
"""How long reading the tickets may take; a run so ends about when the quiet time does (5 min
after the start), holding the lock until then."""


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="court-booker",
        description="Book tennis-court slots in the Vinhomes Resident app via UI automation.",
    )
    parser.add_argument(
        "--config", default="config.toml", help="config file (default: %(default)s)"
    )
    parser.add_argument("--dry-run", action="store_true", help="stop before the final confirmation")
    parser.add_argument("--slots", nargs="+", metavar="SLOT", help='e.g. "18:00 - 19:00"')
    parser.add_argument("--device", help='ADB serial, e.g. 127.0.0.1:16384, or "auto"')
    parser.add_argument(
        "--driver",
        choices=DRIVERS,
        default=AUTO_DRIVER,
        help="drive the device with the instrumentation driver, else uiautomator2 if it does "
        "not start (default: %(default)s), or with one of them only",
    )
    timing = parser.add_mutually_exclusive_group()
    timing.add_argument(
        "--at", metavar="HH:MM[:SS]", help="prepare now, start booking at this time today"
    )
    timing.add_argument(
        "--scheduled", action="store_true", help="like --at, using start_at from the config"
    )
    parser.add_argument(
        "--instance",
        type=int,
        metavar="N",
        help="book with the [[instances]] entry of MuMu instance N only; a run starts one "
        "such process for each entry",
    )
    parser.add_argument("-v", "--verbose", action="store_true", help="show debug output")
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    return parser


def apply_overrides(config: Config, args: argparse.Namespace) -> Config:
    if args.slots:
        config.slots = args.slots
    if args.device:
        config.device = args.device
    return config


WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")


def machine_of(config: Config, index: int | None) -> Config:
    """Return the settings of MuMu instance ``index``: the first machine's, or its entry's."""
    if index is None or index == config.mumu_index:
        return config
    return select_instance(config, index)


def select_instance(config: Config, index: int) -> Config:
    """Return the settings of the ``[[instances]]`` entry of MuMu instance ``index``."""
    for table in config.instances:
        if table.get("mumu_index") == index:
            return instance_config(config, table)
    raise RequestError(f"The config has no [[instances]] entry with mumu_index = {index}")


def instance_argv(args: argparse.Namespace, index: int) -> list[str]:
    """Return the arguments of the process that books with MuMu instance ``index``.

    That process books with the instance's own settings, so ``--slots`` and ``--device``
    stay with this one.
    """
    argv = ["--config", str(Path(args.config).resolve()), "--instance", str(index)]
    argv += ["--driver", args.driver]
    if args.dry_run:
        argv.append("--dry-run")
    if args.at:
        argv += ["--at", args.at]
    if args.scheduled:
        argv.append("--scheduled")
    if args.verbose:
        argv.append("--verbose")
    return argv


def start_instances(
    args: argparse.Namespace, config: Config
) -> list[tuple[int, subprocess.Popen[bytes]]]:
    """Start a process for each ``[[instances]]`` entry and return them with their index.

    Each books like this process, with its own account and settings, run lock, log file,
    history entry and notification, so an instance that fails or freezes holds up no other.
    Its console output is dropped: its log file has it all.
    """
    if not config.instances:
        return []
    if not config.mumu_manager or config.device != AUTO:
        logger.warning(
            'Other MuMu instances need mumu_manager and device = "auto"; booking with '
            "instance %d alone",
            config.mumu_index,
        )
        return []
    started = []
    taken = {config.mumu_index}
    for table in config.instances:
        index = table.get("mumu_index")
        if not isinstance(index, int) or index in taken:
            logger.warning("Skipping the [[instances]] entry with mumu_index = %r", index)
            continue
        taken.add(index)
        command = [*engine_command(), *instance_argv(args, index)]
        try:
            process = subprocess.Popen(command, stdout=subprocess.DEVNULL)
        except OSError as exc:
            logger.warning("Could not start MuMu instance %d's process: %s", index, exc)
            continue
        logger.info("MuMu instance %d books in process %d", index, process.pid)
        started.append((index, process))
    return started


def note_holder(history: History, device: int) -> None:
    """Record whose account the run books with, once the lock keeps it from changing.

    The run books with that account or not at all (:meth:`Booker.check_account`), and books
    all the same when it cannot be told.
    """
    try:
        holder = holder_on(data_folder().database, credentials.default_store(), device)
    except Exception:
        logger.warning("Whose account MuMu %d books with is not known", device, exc_info=True)
        return
    if holder is not None:
        history.set_holder(holder)


def idle_machines(devices: list[int]) -> list[int]:
    """Return the machines of ``devices`` that book with no account chosen, so do not book.

    Without a saved login at all, none (:func:`court_booker.customers.without_account`). When
    the accounts cannot be read, none either: the run books as it did.
    """
    try:
        return without_account(data_folder().database, credentials.default_store(), devices)
    except (sqlite3.Error, CourtBookerError, OSError) as exc:
        logger.warning("The machines' accounts could not be read: %s", exc)
        return []


def wait_for_instances(processes: list[tuple[int, subprocess.Popen[bytes]]]) -> None:
    """Wait for the other instances' processes, so a scheduled task ends after them too."""
    for index, process in processes:
        try:
            code = process.wait()
        except KeyboardInterrupt:  # the Ctrl+C reached them as well
            return
        logger.info("MuMu instance %d finished with exit code %d", index, code)


def print_summary(results: list[RoundResult]) -> None:
    """Log one line per finished round."""
    if not results:
        return
    logger.info("Summary")
    for result in results:
        status = "OK  " if result.ok else "FAIL"
        logger.info("  %s %s  %s  (%.1fs)", status, result.slot, result.detail, result.seconds)


def exit_code(error: CourtBookerError) -> int:
    """Map a run-level error to the process exit code."""
    if isinstance(error, RequestError):
        return EXIT_BAD_REQUEST
    if isinstance(error, DeviceError):
        return EXIT_DEVICE
    if isinstance(error, AppNotReadyError):
        return EXIT_APP_NOT_READY
    if isinstance(error, LockHeldError):
        return EXIT_BUSY
    return EXIT_ROUND_FAILED


def end_process(code: int) -> NoReturn:
    """Exit at once with ``code``, skipping the exit hooks.

    After the emulator froze, a thread may still wait on it, and the exit hook of
    uiautomator2 can wait for that thread: a normal exit could hang until Task Scheduler
    ends the task an hour later.
    """
    logging.shutdown()
    for stream in (sys.stdout, sys.stderr):  # None under pythonw
        if stream is not None:
            stream.flush()
    os._exit(code)


def close_emulator(config: Config) -> None:
    """Shut the MuMu instance down; a failure only logs a warning, as the run is over."""
    logger.info("Closing MuMu instance %d", config.mumu_index)
    try:
        MuMu(Path(config.mumu_manager), config.mumu_index, attempts=CALL_ATTEMPTS).shutdown()
    except EmulatorError as exc:
        logger.warning("Could not close MuMu: %s", exc)


def close_device(device: Any) -> None:
    """Stop the driver after the run, so uiautomator2 and other tools can use the device."""
    try:
        device.close()
    except Exception:  # the rounds are over: a failure here only goes to the log
        logger.warning("Could not stop the driver", exc_info=True)


def read_tickets(
    booker: Booker,
    results: list[RoundResult],
    play_date: date,
    start: datetime | None,
    clock: NtpClock,
    history: History,
    report: Reporter,
    instance: int | None = None,
) -> None:
    """Record the account's tickets, with a picture of each one booked, then its quota.

    An account that has used the month of the next run up is taken off the machine
    (:func:`court_booker.quota_command.release_locked`); else a quota too short for the next
    day's slots is told by a Windows notification (:func:`warn_short_quota`), under
    ``instance`` if given.

    Waits until every machine is done booking, a timed run until :data:`TICKETS_AFTER` the
    start at least, so this takes nothing from the rounds still going on. Raises only
    ``DeviceNotRespondingError`` (a frozen emulator) and ``KeyboardInterrupt``.
    """
    give_up = (start or clock.now()) + TICKETS_LATEST
    if start is not None:
        wait_until(start + TICKETS_AFTER, clock.now)
    while history.other_runs_going():
        if clock.now() >= give_up:
            logger.warning("Another machine is still recorded as booking; reading the tickets")
            break
        time.sleep(1.0)
    folder = data_folder().tickets
    wanted = [
        Wanted(play_date.isoformat(), result.slot, result.court or booker.config.court)
        for result in results
        if result.ok
    ]
    reader = TicketReader(booker, folder, time.monotonic() + TICKETS_SECONDS)
    try:
        reader.read(wanted)
    finally:  # also what was read before the emulator froze
        found = reader.collected
        if found.tickets:
            history.save_tickets(
                booker.config.mumu_index, found.tickets, found.photos, datetime.now()
            )
            report(EventKind.TICKETS_SAVED, tickets=len(found.tickets), photos=len(found.photos))
        send_ticket_pictures(booker.config, found.tickets, found.photos, folder)
    try:
        holder = history.holder
        quota = read_quota(
            booker,
            play_date,
            AFTER,
            report,
            seen=history.seen_on(booker.config.mumu_index),
            expected=None if holder is None else history.known_codes(holder.account_id),
        )
    except DeviceNotRespondingError:
        raise
    except Exception as exc:  # the tickets are saved: this only logs
        logger.warning("Quota not read after the tickets: %s", exc)
        return
    if quota is None:
        return
    if holder is not None:
        from court_booker.quota_command import release_locked  # it imports this module

        if release_locked(booker.config, holder.account_id, [quota], datetime.now()):
            return  # the next run does not book: nothing short to tell
    warn_short_quota(booker.config, quota, holder, instance)


def holder_name(holder: Holder | None) -> str | None:
    """Return whose account a run books with, as the user reads it: ``customer · account``."""
    return None if holder is None else f"{holder.customer} · {holder.account}"


def zalo_link(config: Config) -> Link | None:
    """Return the user's Zalo link when sending there is on; a failure only logs."""
    if not config.zalo_notification:
        return None
    try:
        return read_link(credentials.default_store())
    except Exception:  # reporting never costs anything
        logger.warning("Zalo link not read", exc_info=True)
        return None


def discord_link(config: Config) -> discord.Link | None:
    """Return the user's Discord link when sending there is on; a failure only logs."""
    if not config.discord_notification:
        return None
    try:
        return discord.read_link(credentials.default_store())
    except Exception:  # reporting never costs anything
        logger.warning("Discord link not read", exc_info=True)
        return None


def send_ticket_pictures(
    config: Config,
    tickets: Sequence[Ticket],
    photos: Mapping[str, str],
    folder: Path,
) -> None:
    """Send the picture of each ticket just booked to the user's Zalo, if linked.

    Discord gets them in the run's one message instead (:func:`send_run_summary`).
    """
    if not photos:
        return
    link = zalo_link(config)
    if link is None:
        return
    pictures = []
    for ticket in tickets:
        name = photos.get(ticket.code)
        if name is None:
            continue
        caption = format_ticket_caption(
            court=ticket.court,
            play_date=date.fromisoformat(ticket.play_date),
            slot=ticket.slot,
            language=config.notification_language,
        )
        pictures.append((folder / name, caption))
    send_tickets(link, pictures)


def send_run_summary(config: Config, order: Sequence[int], since: datetime) -> None:
    """Send a run's one message to Discord once all its machines are done and saved.

    Nothing when Discord is not linked or no machine ran; a failure only logs.
    """
    link = discord_link(config)
    if link is None:
        return
    try:
        built = run_summary(order, since, config.notification_language)
    except Exception:  # reporting never costs anything
        logger.warning("The run's Discord message not written", exc_info=True)
        return
    if built is not None:
        summary, pictures = built
        discord.send_summary(link, summary.headline, summary.text, summary.tone, pictures)


def run_summary(
    order: Sequence[int], since: datetime, language: str
) -> tuple[Summary, list[Path]] | None:
    """Return a run's one message and its tickets' pictures, read back from the history.

    The newest real run of each machine of ``order`` started at ``since`` or later, with its
    slots, account and the tickets booked; ``None`` when no machine ran.
    """
    folder = data_folder()
    db = history_read.open_read_only(folder.database)
    try:
        runs = history_read.runs_since(db, since.isoformat(timespec="milliseconds"), order)
    finally:
        db.close()
    days = [run["play_date"] for run in runs if run["play_date"]]
    if not days:
        return None
    machines = []
    pictures = []
    for run in runs:
        slots = []
        for slot in run["slots"]:
            ticket = run["tickets"].get(slot["slot"]) if slot["ok"] else None
            code = None if ticket is None else ticket["code"]
            slots.append(SlotOutcome(slot["slot"], slot["ok"], slot["reason"], code))
            if ticket is not None and ticket["photo"]:
                pictures.append(folder.tickets / ticket["photo"])
        machines.append(
            MachineOutcome(
                number=list(order).index(run["device"]) + 1,
                court=run["court"],
                customer=run["customer"] or None,
                account=run["account"] or None,
                slots=tuple(slots),
                status=run["status"],
                error=run["error"],
            )
        )
    return format_summary(machines, date.fromisoformat(days[0]), language), pictures


def warn_short_quota(
    config: Config, quota: Quota, holder: Holder | None, instance: int | None
) -> None:
    """Tell the user when the next day's run has fewer left than the slots it books.

    They have the day to choose another account; a run never puts one on by itself. Only
    when Windows notifications are on; a failure only logs.
    """
    left = next_short(quota, len(config.slots))
    if left is not None:
        tell_short_quota(config, quota, left, holder, instance)


def tell_short_quota(
    config: Config, quota: Quota, left: int, holder: Holder | None, instance: int | None
) -> None:
    """Tell the user the next run has ``left`` of ``quota``'s utility, fewer than its slots."""
    logger.warning(
        "The next run has %d of %s left for %d slot(s): choose another account",
        left,
        quota.utility,
        len(config.slots),
    )
    if not config.windows_notification:
        return
    try:
        title, body = format_quota_warning(
            utility=quota.utility,
            month=quota.month,
            left=left,
            limit=MONTH_LIMIT,
            slots=len(config.slots),
            account=holder_name(holder),
            language=config.notification_language,
            instance=instance,
            sport=config.sport,
        )
        send_windows(title, body)
    except Exception:  # reporting never costs anything
        logger.warning("Windows notification not shown", exc_info=True)


def run_trigger(args: argparse.Namespace) -> str:
    """Return what started the run: ``scheduled``, ``dry_run`` or ``manual``."""
    if args.scheduled:
        return "scheduled"
    return "dry_run" if args.dry_run else "manual"


def run_status(results: list[RoundResult], error: str | None, interrupted: bool) -> str:
    """Return ``ok``, ``partial``, ``failed`` or ``interrupted`` for a finished run."""
    if interrupted:
        return "interrupted"
    booked = sum(result.ok for result in results)
    if results and booked == len(results) and error is None:
        return "ok"
    return "partial" if booked else "failed"


def notify_outcome(
    config: Config,
    results: list[RoundResult],
    error: str | None,
    *,
    dry_run: bool,
    interrupted: bool,
    target: date,
) -> None:
    """Show the outcome as a Windows notification and send it to Zalo, each if it is on.

    Both get the same short report. Only a real run goes to Zalo; a dry run is watched at the
    PC. Discord gets the whole run's one message at its end instead (:func:`send_run_summary`).
    A failure only logs.
    """
    link = None if dry_run else zalo_link(config)
    if not config.windows_notification and link is None:
        return
    try:
        title, body = format_notification(
            results,
            error,
            dry_run=dry_run,
            interrupted=interrupted,
            target=target,
            court=config.court,
            language=config.notification_language,
        )
    except Exception:  # reporting never costs a booking
        logger.warning("Notification not written", exc_info=True)
        return
    if config.windows_notification:
        try:
            send_windows(title, body)
        except Exception:  # reporting never costs a booking
            logger.warning("Windows notification not shown", exc_info=True)
    if link is not None:
        send_report(link, format_chat_report(title, body))


def setup_main(argv: list[str]) -> int:
    """Run ``court-booker setup``: check the PC and MuMu; ``--auto`` fixes what it can."""
    parser = argparse.ArgumentParser(
        prog="court-booker setup",
        description="Check the PC and the emulator for booking; --auto fixes what it can.",
    )
    parser.add_argument(
        "--config", default="config.toml", help="config file (default: %(default)s)"
    )
    parser.add_argument("--auto", action="store_true", help="fix every item that can be fixed")
    parser.add_argument(
        "--restart-mumu",
        action="store_true",
        help="with --auto, restart a running MuMu to apply its new screen",
    )
    args = parser.parse_args(argv)
    configure_logging()
    try:
        config = load_config(args.config)
        tools = find_tools(config)
        results = run_auto_setup(args, config, tools) if args.auto else run_checks(config, tools)
    except CourtBookerError as exc:
        logger.error("%s", exc)
        return exit_code(exc)
    for result in results:
        print(f"{result.status.value:8} {result.item:15} {result.detail}")
    done = all(result.status in (Status.OK, Status.FIXED) for result in results)
    return EXIT_OK if done else EXIT_ROUND_FAILED


def run_auto_setup(args: argparse.Namespace, config: Config, tools: Tools) -> list[Check]:
    """Run auto setup with its log file and its history, like a run."""
    now = datetime.now()
    check_quiet_time(now, config.wake_at, config.start_at, "auto setup")
    if config.log_dir:
        logger.debug(
            "Logging to %s", add_file_handler(Path(args.config).resolve().parent / config.log_dir)
        )
    folder = data_folder()
    history = open_history(folder.database)
    report = Reporter(LogSink() if history is None else MultiSink(LogSink(), history))
    try:
        return device_setup.run_auto_setup(
            config,
            Path(args.config),
            tools,
            folder.lock,
            report,
            restart_mumu=args.restart_mumu,
            now=now,
        )
    finally:
        if history is not None:
            close_history(history)


def serve(argv: list[str]) -> int:
    """Run ``court-booker serve``; the backend is imported only here, runs do not need it."""
    try:
        from court_booker.api.server import main as serve_main
    except ModuleNotFoundError as exc:
        configure_logging()
        logger.error('The backend needs the app extra (pip install -e ".[app]"): %s', exc)
        return EXIT_BAD_REQUEST
    return serve_main(argv)


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if argv[:1] == ["schedule"]:
        return schedule.main(argv[1:])
    if argv[:1] == ["setup"]:
        return setup_main(argv[1:])
    if argv[:1] == ["serve"]:
        return serve(argv[1:])
    if argv[:1] == ["cancel"]:
        from court_booker import cancel  # it uses this module's helpers

        return cancel.main(argv[1:])
    if argv[:1] == ["quota"]:
        from court_booker import quota_command

        return quota_command.main(argv[1:])
    if argv[:1] == ["evening"]:
        from court_booker import quota_command

        return quota_command.evening(argv[1:])
    if argv[:1] == ["time-sync"]:
        from court_booker import time_sync

        return time_sync.main(argv[1:])
    if argv[:1] == ["install-app"]:
        from court_booker import app_install

        return app_install.main(argv[1:])
    if argv[:1] == ["new-machine"]:
        from court_booker import new_machine

        return new_machine.main(argv[1:])
    args = build_parser().parse_args(argv)
    configure_logging(verbose=args.verbose)
    trigger = run_trigger(args)
    report = Reporter(MultiSink(LogSink()))
    history: History | None = None
    lock: RunLock | None = None
    started = False
    results: list[RoundResult] = []
    config: Config | None = None
    device: Any = None
    supervisor: Supervisor | None = None
    error: str | None = None
    frozen = False
    start: datetime | None = None
    instances: list[tuple[int, subprocess.Popen[bytes]]] = []
    bookers: list[Booker] = []
    clock: NtpClock | None = None
    off_day = False
    idle = False
    full: Config | None = None
    order: list[int] = []
    # Before any run of this one is recorded: the runs of its machines start at this or later.
    since = datetime.now()
    try:
        config = apply_overrides(load_config(args.config), args)
        full = config
        # The machines are launched in the order the config lists them, one after another.
        order = [config.mumu_index, *(table.get("mumu_index") for table in config.instances)]
        launch_after = order[: order.index(args.instance)] if args.instance in order else []
        if args.instance is not None:
            config = select_instance(config, args.instance)
        log_dir: Path | None = None
        if config.log_dir:
            # Relative to the config file, since a scheduled task may start elsewhere.
            log_dir = Path(args.config).resolve().parent / config.log_dir
            suffix = "" if args.instance is None else f"-mumu{args.instance}"
            logger.debug("Logging to %s", add_file_handler(log_dir, suffix=suffix))
        # Opened after the log file, so a database that cannot be opened is in the log.
        history = open_history(data_folder().database)
        if history is not None:
            report = Reporter(MultiSink(LogSink(), history))
        logger.info("court-booker %s", __version__)
        # Shows whether the scheduled task ran the runner folder or a development checkout.
        logger.debug("Python %s, code in %s", sys.executable, Path(__file__).resolve().parent)
        now = datetime.now()
        if trigger == "dry_run":
            check_quiet_time(now, config.wake_at, config.start_at, "dry run")
        start_text = config.start_at if args.scheduled else args.at
        start = resolve_start(start_text, now) if start_text else None
        play_day = (start or now).date() + timedelta(days=DAYS_AHEAD)
        if args.scheduled:
            # A machine off that day, or with no account chosen, neither books nor boots: the
            # ones after it need not wait.
            no_account = idle_machines([i for i in order if isinstance(i, int)])
            launch_after = [
                i
                for i in launch_after
                if books_on(machine_of(full, i), play_day) and i not in no_account
            ]
            off_day = not books_on(config, play_day)
            idle = off_day or config.mumu_index in no_account
        if off_day:
            logger.info(
                "MuMu %d books for %s only, not for %s",
                config.mumu_index,
                ", ".join(WEEKDAYS[day] for day in sorted(config.days)),
                play_day.isoformat(),
            )
        elif idle:
            logger.warning("MuMu %d has no account chosen: it does not book", config.mumu_index)
        if idle and args.instance is not None:
            if history is not None:
                close_history(history)
            return EXIT_OK
        if not idle:
            report(
                EventKind.RUN_STARTED,
                trigger=trigger,
                dry_run=args.dry_run,
                slots=list(config.slots),
                start=None if start is None else start.isoformat(timespec="seconds"),
                version=__version__,
                device=config.mumu_index,
            )
        started = not idle
        folder = data_folder()
        lock = RunLock(
            folder.lock if args.instance is None else folder.instance_lock(args.instance), report
        )
        with keep_awake():
            # Inside keep_awake: a PC woken for the scheduled run must not sleep while it waits.
            if args.scheduled and start is not None:
                lock.acquire_for_schedule(trigger, start - TAKE_OVER_AHEAD)
            else:
                lock.acquire(trigger)
            if args.instance is None:
                if history is not None and lock.held is not None:
                    history.interrupt_stale_runs()
                # Only now: the cleanup above would take the instances' runs for stale ones.
                instances = start_instances(args, config)
            if idle:
                wait_for_instances(instances)
                instances = []
            elif history is not None:
                note_holder(history, config.mumu_index)
            if not idle:
                clock = NtpClock(config.ntp_server, ntp_offset)
                if start is not None:
                    clock.measure()
                supervisor = Supervisor(
                    config, args.driver, report, now=clock.now, launch_after=launch_after
                )
                device = supervisor.device
                run_booking(
                    device,
                    config,
                    supervisor=supervisor,
                    dry_run=args.dry_run,
                    start=start,
                    clock=clock,
                    results=results,
                    report=report,
                    login_for=lambda: credentials.default_store().read(config.mumu_index),
                    account_seen=lambda: (
                        None if history is None else history.last_account(config.mumu_index)
                    ),
                    screens=None if log_dir is None else log_dir / "screens",
                    on_booker=bookers.append,
                    on_race=None if history is None else history.hold,
                )
        code = EXIT_OK if all(result.ok for result in results) else EXIT_ROUND_FAILED
    except KeyboardInterrupt:
        logger.warning("Interrupted")
        error, code = "interrupted", EXIT_INTERRUPTED
    except CourtBookerError as exc:
        logger.error("%s", exc)
        error, code = str(exc), exit_code(exc)
        frozen = isinstance(exc, DeviceNotRespondingError)
    except Exception as exc:  # an unattended run must still log and report
        logger.exception("Unexpected error")
        error, code = repr(exc), EXIT_ROUND_FAILED
    if history is not None:  # the rounds are over: what they held is written now
        history.release()

    # The driver stays for the tickets, read once all the rest is done and reported. A round
    # the app refused for the quota reads them too: what the account holds is not what was
    # known, and the quota read after them tells it at once (a locked account comes off).
    tickets = (
        bool(bookers)
        and clock is not None
        and history is not None
        and error is None
        and not args.dry_run
        and any(result.ok or result.quota_full for result in results)
    )
    if device is not None and not frozen and not tickets:
        close_device(device)
    print_summary(results)
    if started:
        report(
            EventKind.RUN_FINISHED,
            status=run_status(results, error, code == EXIT_INTERRUPTED),
            booked=sum(result.ok for result in results),
            total=len(results),
            error=error,
        )
    # Each instance of a run with several reports on its own, under its number.
    shown = config or Config()  # also after a config that did not load: the defaults
    instance = shown.mumu_index if args.instance is not None or instances else None
    if not idle:  # else nothing was booked or tried: nothing to tell
        notify_outcome(
            shown,
            results,
            error,
            dry_run=args.dry_run,
            interrupted=code == EXIT_INTERRUPTED,
            target=(start or datetime.now()).date() + timedelta(days=DAYS_AHEAD),
        )
    tickets_froze = False
    if tickets and clock is not None and history is not None:
        target = (start or datetime.now()).date() + timedelta(days=DAYS_AHEAD)
        try:
            with keep_awake():
                read_tickets(bookers[0], results, target, start, clock, history, report, instance)
        except DeviceNotRespondingError as exc:
            tickets_froze = True
            logger.warning("Tickets not read: %s", exc)
        except KeyboardInterrupt:
            logger.warning("Interrupted while reading the tickets")
        except Exception:  # the bookings are made and reported
            logger.warning("Tickets not read", exc_info=True)
        if not tickets_froze:
            close_device(device)
    # A real run closes MuMu once its rounds ran; the next run starts it again. MuMu stays
    # open after a dry run, Ctrl+C or an error before the rounds, for whoever is at the PC,
    # and when frozen, since MuMuManager does not shut a frozen instance down.
    if (
        config is not None
        and config.mumu_manager
        and not args.dry_run
        and results
        and code != EXIT_INTERRUPTED
        and not frozen
        and not tickets_froze
    ):
        close_emulator(config)
    if not frozen:
        # Holding the lock meanwhile: the run, with its instances, is still going on.
        wait_for_instances(instances)
        if args.instance is None and not args.dry_run:
            forget_expired(data_folder(), datetime.now().date())
    if args.instance is None and not args.dry_run and full is not None:
        if frozen:  # the other machines may still book: their outcome belongs in the message
            wait_for_instances(instances)
        # Once every machine is done and saved: the run's one message, all its machines in it.
        send_run_summary(full, [index for index in order if isinstance(index, int)], since)
    if lock is not None:
        lock.release()
    if history is not None:
        close_history(history)
    # A device call that hung, even one a repair got past, leaves a thread waiting on it.
    if frozen or getattr(device, "ever_hung", False) or getattr(device, "hung", False):
        end_process(code)
    return code
