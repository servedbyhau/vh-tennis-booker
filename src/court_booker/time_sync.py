"""Set the Windows clock to NTP time just before the morning run opens MuMu.

The Vinhomes app opens its bookings by Android's clock, and Android in MuMu takes the Windows
clock only when the instance starts; later changes of the Windows clock never reach it
(field notes, "Clocks"). The Windows clock drifts about 0.4 s a day between its own syncs and
can be seconds off after the PC wakes, so the app's 06:00 came up to 0.25 s late on Android.

Switched on (once, with the administrator's consent), Windows takes its time from
time.google.com and a task of the SYSTEM account sets the clock a minute and half a minute
before the wake time, waking the PC for it: MuMu, opened at the wake time, then starts with
the right time. Only an administrator may set the clock, so switching on and off runs
``court-booker time-sync install|remove`` elevated (Windows asks first). The task cannot be
read without those rights, so whether it was set up is kept in the data folder.
"""

from __future__ import annotations

import argparse
import json
import logging
import subprocess
import sys
import tempfile
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from pathlib import Path
from xml.sax.saxutils import escape

from court_booker.clock import parse_time
from court_booker.emulator import Run, run_command
from court_booker.engine import engine_command
from court_booker.errors import CourtBookerError
from court_booker.logging_setup import LOGGER_NAME, configure_logging

logger = logging.getLogger(LOGGER_NAME)

TASK_NAME = "court-booker-timesync"
SERVER = "time.google.com"
AHEAD = (timedelta(minutes=1), timedelta(seconds=30))
"""How long before the wake time the clock is set: twice, should the network be slow to come
back after the PC wakes."""
ELEVATED_WAIT = 300.0
"""How long switching waits for the elevated process, Windows' question included."""
DECLINED = 1223
"""ERROR_CANCELLED: the user answered No to Windows' question."""

_TASK_XML = """<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Set the Windows clock to NTP time before Court Booker opens MuMu.</Description>
  </RegistrationInfo>
  <Triggers>
{triggers}
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>S-1-5-18</UserId>
      <RunLevel>HighestAvailable</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <WakeToRun>true</WakeToRun>
    <ExecutionTimeLimit>PT5M</ExecutionTimeLimit>
    <Enabled>true</Enabled>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>cmd.exe</Command>
      <Arguments>/c "net start w32time &gt;nul 2&gt;&amp;1 &amp; w32tm /resync /force"</Arguments>
    </Exec>
  </Actions>
</Task>
"""

_TRIGGER_XML = """    <CalendarTrigger>
      <StartBoundary>{start}</StartBoundary>
      <Enabled>true</Enabled>
      <ScheduleByDay>
        <DaysInterval>1</DaysInterval>
      </ScheduleByDay>
    </CalendarTrigger>"""


class TimeSyncError(CourtBookerError):
    """The clock sync could not be set up or removed."""


class TimeSyncDeclinedError(TimeSyncError):
    """The user answered No when Windows asked for administrator rights."""


@dataclass(frozen=True)
class TimeSync:
    """Whether the clock is set before each wake, and at what times."""

    on: bool
    times: tuple[str, ...] = ()


def sync_times(wake_at: str) -> tuple[str, ...]:
    """Return when the clock is set, ``HH:MM:SS``: a minute and half a minute before ``wake_at``."""
    wake = datetime.combine(date(2000, 1, 2), parse_time(wake_at, "wake_at"))
    return tuple((wake - ahead).strftime("%H:%M:%S") for ahead in AHEAD)


def build_task_xml(times: Sequence[str], today: date) -> str:
    """Return the Task Scheduler XML of the SYSTEM task that sets the clock daily at ``times``."""
    triggers = "\n".join(
        _TRIGGER_XML.format(
            start=escape(
                datetime.combine(today, parse_time(time, "time")).isoformat(timespec="seconds")
            )
        )
        for time in times
    )
    return _TASK_XML.format(triggers=triggers)


def read(marker: Path) -> TimeSync:
    """Tell whether the clock sync was set up, from ``marker`` in the data folder."""
    try:
        saved = json.loads(marker.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return TimeSync(on=False)
    times = saved.get("times") if isinstance(saved, dict) else None
    if not isinstance(times, list) or not all(isinstance(time, str) for time in times):
        return TimeSync(on=False)
    return TimeSync(on=True, times=tuple(times))


Elevate = Callable[[Sequence[str], float], int]
"""Run a command as administrator and return its exit code; raises when declined."""


def switch(
    on: bool,
    marker: Path,
    wake_at: str,
    elevate: Elevate | None = None,
    engine: Sequence[str] | None = None,
) -> TimeSync:
    """Set up the clock sync before each wake, or remove it, as administrator.

    Raises :class:`TimeSyncDeclinedError` when the user declines, :class:`TimeSyncError` when
    the elevated process fails; ``marker`` changes only once it succeeded.
    """
    elevate = run_elevated if elevate is None else elevate
    engine = engine_command(windowless=True) if engine is None else engine
    times = sync_times(wake_at)
    arguments = ["time-sync", "install", *times] if on else ["time-sync", "remove"]
    code = elevate([*engine, *arguments], ELEVATED_WAIT)
    if code != 0:
        raise TimeSyncError(f"time-sync {arguments[1]} ended with exit code {code}")
    if on:
        marker.parent.mkdir(parents=True, exist_ok=True)
        marker.write_text(json.dumps({"times": list(times)}) + "\n", encoding="utf-8")
        logger.info("The clock is set to %s time daily at %s", SERVER, ", ".join(times))
        return TimeSync(on=True, times=times)
    marker.unlink(missing_ok=True)
    logger.info("The clock is no longer set before each wake")
    return TimeSync(on=False)


def run_elevated(argv: Sequence[str], timeout: float) -> int:  # pragma: no cover - Windows UAC
    """Run ``argv`` as administrator, Windows asking first; return its exit code."""
    if sys.platform != "win32":
        raise TimeSyncError("Setting the clock needs Windows")
    import ctypes
    from ctypes import wintypes

    class ShellExecuteInfo(ctypes.Structure):
        _fields_ = [
            ("cbSize", wintypes.DWORD),
            ("fMask", ctypes.c_ulong),
            ("hwnd", wintypes.HWND),
            ("lpVerb", wintypes.LPCWSTR),
            ("lpFile", wintypes.LPCWSTR),
            ("lpParameters", wintypes.LPCWSTR),
            ("lpDirectory", wintypes.LPCWSTR),
            ("nShow", ctypes.c_int),
            ("hInstApp", wintypes.HINSTANCE),
            ("lpIDList", ctypes.c_void_p),
            ("lpClass", wintypes.LPCWSTR),
            ("hkeyClass", wintypes.HKEY),
            ("dwHotKey", wintypes.DWORD),
            ("hIcon", wintypes.HANDLE),
            ("hProcess", wintypes.HANDLE),
        ]

    see_mask_nocloseprocess, see_mask_noasync, sw_hide = 0x40, 0x100, 0
    info = ShellExecuteInfo()
    info.cbSize = ctypes.sizeof(info)
    info.fMask = see_mask_nocloseprocess | see_mask_noasync
    info.lpVerb = "runas"
    info.lpFile = argv[0]
    info.lpParameters = subprocess.list2cmdline(list(argv[1:]))
    info.nShow = sw_hide
    shell32 = ctypes.WinDLL("shell32", use_last_error=True)
    kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
    if not shell32.ShellExecuteExW(ctypes.byref(info)):
        error = ctypes.get_last_error()
        if error == DECLINED:
            raise TimeSyncDeclinedError("Administrator rights were not given")
        raise TimeSyncError(f"Could not start as administrator (error {error})")
    try:
        if kernel32.WaitForSingleObject(info.hProcess, int(timeout * 1000)) != 0:
            raise TimeSyncError("Setting the clock did not finish in time")
        code = wintypes.DWORD()
        kernel32.GetExitCodeProcess(info.hProcess, ctypes.byref(code))
        return int(code.value)
    finally:
        kernel32.CloseHandle(info.hProcess)


def install(times: Sequence[str], run: Run = run_command, today: date | None = None) -> None:
    """Take Windows' time from :data:`SERVER`, set it now, and add the task (as administrator)."""
    _run(run, "sc.exe", "config", "w32time", "start=", "auto")
    _try(run, "net", "start", "w32time")  # one already running answers an error: nothing to do
    _run(run, "w32tm", "/config", f"/manualpeerlist:{SERVER},0x8", "/syncfromflags:manual")
    _run(run, "w32tm", "/config", "/update")
    xml = build_task_xml(times, today or date.today())
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "task.xml"
        path.write_text(xml, encoding="utf-16")
        _run(run, "schtasks", "/Create", "/TN", TASK_NAME, "/XML", str(path), "/F")
    _try(run, "w32tm", "/resync", "/force")  # the network may be down: the task tries again


def remove(run: Run = run_command) -> None:
    """Delete the task (as administrator); Windows keeps taking its time from :data:`SERVER`."""
    if _try(run, "schtasks", "/Query", "/TN", TASK_NAME):
        _run(run, "schtasks", "/Delete", "/TN", TASK_NAME, "/F")


def main(argv: list[str]) -> int:
    """Run ``court-booker time-sync install HH:MM:SS... | remove``, as administrator."""
    parser = argparse.ArgumentParser(
        prog="court-booker time-sync",
        description="Set the Windows clock to NTP time before each wake (administrator only).",
    )
    parser.add_argument("action", choices=["install", "remove"])
    parser.add_argument("times", nargs="*", metavar="HH:MM:SS", help="when to set the clock")
    args = parser.parse_args(argv)
    configure_logging()
    try:
        if args.action == "install":
            if not args.times:
                parser.error("install needs the times")
            install(args.times)
            logger.info("Task %r sets the clock daily at %s", TASK_NAME, ", ".join(args.times))
        else:
            remove()
            logger.info("Task %r removed", TASK_NAME)
    except CourtBookerError as exc:
        logger.error("%s", exc)
        return 1
    return 0


def _try(run: Run, *argv: str) -> bool:
    """Run ``argv`` and tell whether it succeeded; a failure is only logged."""
    try:
        result = run(list(argv))
    except (OSError, subprocess.SubprocessError) as exc:
        logger.info("%s could not run: %s", argv[0], exc)
        return False
    return result.returncode == 0


def _run(run: Run, *argv: str) -> str:
    try:
        result = run(list(argv))
    except (OSError, subprocess.SubprocessError) as exc:
        raise TimeSyncError(f"{argv[0]} could not run: {exc}") from exc
    if result.returncode != 0:
        detail = (result.stderr or result.stdout).strip()
        raise TimeSyncError(f"{' '.join(argv[:2])} failed: {detail}")
    return result.stdout
