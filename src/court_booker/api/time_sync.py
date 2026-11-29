"""Time-sync route: whether Windows sets its clock to NTP time before each wake, and its switch."""

# No `from __future__ import annotations`: FastAPI and Pydantic read the annotations at run
# time.
from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict

from court_booker import time_sync
from court_booker.api.activity import record
from court_booker.api.context import Context
from court_booker.events import EventKind

router = APIRouter(prefix="/api", tags=["setup"])


class TimeSyncState(BaseModel):
    """Whether the clock is set to NTP time before each wake, and when (``HH:MM:SS``)."""

    on: bool
    times: list[str]


class TimeSyncSwitch(BaseModel):
    """Set the clock before each wake, or stop."""

    model_config = ConfigDict(extra="forbid")

    on: bool


def answer(found: time_sync.TimeSync) -> TimeSyncState:
    return TimeSyncState(on=found.on, times=list(found.times))


@router.get("/time-sync", response_model=TimeSyncState)
def read_time_sync(context: Context) -> TimeSyncState:
    """Tell whether the clock sync was set up from this app."""
    return answer(time_sync.read(context.data.time_sync))


@router.put("/time-sync", response_model=TimeSyncState)
def switch_time_sync(context: Context, switch: TimeSyncSwitch) -> TimeSyncState:
    """Set the Windows clock to time.google.com a minute and half a minute before the wake time,
    waking the PC for it, or remove that task. Windows asks for administrator rights first and
    the answer waits for it. Records ``settings_saved``. 409 ``time_sync_declined`` when the
    rights were not given, 503 ``time_sync`` when setting it up failed."""
    found = time_sync.switch(switch.on, context.data.time_sync, context.config().wake_at)
    record(context, EventKind.SETTINGS_SAVED, changed=["time_sync"])
    return answer(found)
