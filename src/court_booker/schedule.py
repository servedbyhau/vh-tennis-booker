"""Register the daily Windows scheduled tasks: the booking run, and the evening's quota read."""

from __future__ import annotations

import argparse
import getpass
import logging
import os
import tempfile
from collections.abc import Sequence
from datetime import date, datetime, timedelta
from pathlib import Path
from xml.sax.saxutils import escape

from court_booker.clock import parse_time
from court_booker.config import load_config
from court_booker.device_setup import ensure_wake_timers
from court_booker.emulator import Run, run_command
from court_booker.engine import engine_command
from court_booker.errors import CourtBookerError, RequestError, ScheduleError
from court_booker.logging_setup import LOGGER_NAME, configure_logging

logger = logging.getLogger(LOGGER_NAME)

TASK_NAME = "court-booker"
EVENING_TASK_NAME = "court-booker-evening"
EVENING_AT = "21:05"
"""Five minutes after the app stops taking bookings for the day (21:00)."""

_TASK_XML = """<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>{description}</Description>
  </RegistrationInfo>
  <Triggers>
    <CalendarTrigger>
      <StartBoundary>{start_boundary}</StartBoundary>
      <Enabled>true</Enabled>
      <ScheduleByDay>
        <DaysInterval>1</DaysInterval>
      </ScheduleByDay>
    </CalendarTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>{user}</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>{late}</StartWhenAvailable>
    <WakeToRun>true</WakeToRun>
    <ExecutionTimeLimit>{limit}</ExecutionTimeLimit>
    <Enabled>true</Enabled>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>{command}</Command>
      <Arguments>{arguments}</Arguments>
      <WorkingDirectory>{workdir}</WorkingDirectory>
    </Exec>
  </Actions>
</Task>
"""


def next_start(now: datetime, start_at: str) -> datetime:
    """Return the next booking start: today at ``start_at`` if still ahead, else tomorrow."""
    start = datetime.combine(now.date(), parse_time(start_at, "start_at"))
    return start if start > now else start + timedelta(days=1)


def current_user() -> str:
    """Return ``DOMAIN\\user`` for the task principal."""
    domain = os.environ.get("USERDOMAIN")
    user = getpass.getuser()
    return f"{domain}\\{user}" if domain else user


def build_task_xml(
    *,
    wake_at: str,
    engine: Sequence[str],
    config_path: Path,
    user: str,
    today: date,
) -> str:
    """Return Task Scheduler XML running ``--scheduled`` daily at ``wake_at``.

    The task wakes the PC from sleep and runs only while ``user`` is signed in,
    because the emulator needs the interactive desktop. A start missed (the PC did not wake)
    runs as soon as it can: before the start time it still books, after it the run ends at
    once (the start time has passed).
    """
    return _task_xml(
        description="Wake the PC and book tennis courts when bookings open.",
        at=wake_at,
        arguments=[*engine[1:], f'--config "{config_path}" --scheduled'],
        late=True,
        engine=engine,
        config_path=config_path,
        user=user,
        today=today,
    )


def build_evening_xml(
    *,
    engine: Sequence[str],
    config_path: Path,
    user: str,
    today: date,
) -> str:
    """Return Task Scheduler XML running ``evening`` daily at :data:`EVENING_AT`.

    It wakes the PC as the booking task does; a start missed (the PC was off or asleep without
    waking) runs as soon as it can, and the evening itself does nothing outside its hours
    (:func:`court_booker.quota_command.evening_hours`), so a late read never holds MuMu when
    the run wants it. It may take the night: each account not read is read again.
    """
    return _task_xml(
        description="Read what each Vinhomes account has left for the next morning's booking.",
        at=EVENING_AT,
        arguments=[*engine[1:], f'evening --config "{config_path}"'],
        late=True,
        limit="PT9H",
        engine=engine,
        config_path=config_path,
        user=user,
        today=today,
    )


def _task_xml(
    *,
    description: str,
    at: str,
    arguments: Sequence[str],
    late: bool,
    limit: str = "PT1H",
    engine: Sequence[str],
    config_path: Path,
    user: str,
    today: date,
) -> str:
    start = datetime.combine(today, parse_time(at, "wake_at"))
    return _TASK_XML.format(
        description=escape(description),
        start_boundary=start.isoformat(timespec="seconds"),
        late="true" if late else "false",
        limit=limit,
        user=escape(user),
        command=escape(engine[0]),
        arguments=escape(" ".join(arguments)),
        workdir=escape(str(config_path.parent)),
    )


def install(
    config_path: Path,
    wake_at: str,
    run: Run = run_command,
    engine: Sequence[str] | None = None,
    user: str | None = None,
    today: date | None = None,
) -> None:
    """Create or replace the booking task and the evening's quota read."""
    common = {
        "engine": engine or engine_command(windowless=True),
        "config_path": config_path,
        "user": user or current_user(),
        "today": today or date.today(),
    }
    _create(run, TASK_NAME, build_task_xml(wake_at=wake_at, **common))
    _create(run, EVENING_TASK_NAME, build_evening_xml(**common))


def _create(run: Run, name: str, xml: str) -> None:
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "task.xml"
        path.write_text(xml, encoding="utf-16")
        _schtasks(run, "/Create", "/TN", name, "/XML", str(path), "/F")


def remove(run: Run = run_command) -> None:
    """Delete the booking task, and the evening's read if it is there."""
    _schtasks(run, "/Delete", "/TN", TASK_NAME, "/F")
    if _exists(run, EVENING_TASK_NAME):
        _schtasks(run, "/Delete", "/TN", EVENING_TASK_NAME, "/F")


def installed(run: Run = run_command) -> bool:
    """Return whether the daily booking task exists."""
    return _exists(run, TASK_NAME)


def _exists(run: Run, name: str) -> bool:
    try:
        result = run(["schtasks", "/Query", "/TN", name])
    except OSError as exc:
        raise ScheduleError(f"schtasks could not run: {exc}") from exc
    return result.returncode == 0


def status(run: Run = run_command) -> str:
    """Return the scheduled tasks' details as printed by ``schtasks``."""
    found = [_schtasks(run, "/Query", "/TN", TASK_NAME, "/V", "/FO", "LIST")]
    if _exists(run, EVENING_TASK_NAME):
        found.append(_schtasks(run, "/Query", "/TN", EVENING_TASK_NAME, "/V", "/FO", "LIST"))
    return "\n".join(found)


def main(argv: list[str]) -> int:
    """Run ``court-booker schedule install|remove|status``."""
    parser = argparse.ArgumentParser(
        prog="court-booker schedule",
        description="Manage the daily Windows scheduled task.",
    )
    parser.add_argument("action", choices=["install", "remove", "status"])
    parser.add_argument(
        "--config", default="config.toml", help="config file (default: %(default)s)"
    )
    parser.add_argument("--wake", metavar="HH:MM", help="task time; default wake_at in config")
    args = parser.parse_args(argv)
    configure_logging()

    try:
        if args.action == "install":
            config_path = Path(args.config).resolve()
            if not config_path.is_file():
                raise RequestError(f"{config_path} not found; create it from config.example.toml")
            config = load_config(config_path)
            wake_at = args.wake or config.wake_at
            if parse_time(wake_at, "wake_at") >= parse_time(config.start_at, "start_at"):
                raise RequestError(f"wake_at {wake_at} must be before start_at {config.start_at}")
            install(config_path, wake_at)
            logger.info(
                "Task %r runs daily at %s and books at %s", TASK_NAME, wake_at, config.start_at
            )
            logger.info("Task %r reads the quota daily at %s", EVENING_TASK_NAME, EVENING_AT)
            ensure_wake_timers()
        elif args.action == "remove":
            remove()
            logger.info("Tasks %r and %r removed", TASK_NAME, EVENING_TASK_NAME)
        else:
            print(status())
    except CourtBookerError as exc:
        logger.error("%s", exc)
        return 1
    return 0


def _schtasks(run: Run, *args: str) -> str:
    try:
        result = run(["schtasks", *args])
    except OSError as exc:
        raise ScheduleError(f"schtasks could not run: {exc}") from exc
    if result.returncode != 0:
        detail = (result.stderr or result.stdout).strip()
        raise ScheduleError(f"schtasks {args[0]} failed: {detail}")
    return result.stdout
