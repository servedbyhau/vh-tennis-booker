"""Settings routes: the booking settings of ``config.toml``, read and saved."""

# No `from __future__ import annotations`: FastAPI and Pydantic read the annotations at run
# time.
import logging
from dataclasses import replace
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from court_booker.api.activity import record
from court_booker.api.context import Context
from court_booker.api.errors import InvalidSettingsError
from court_booker.config import (
    INSTANCE_KEYS,
    Config,
    config_from_dict,
    config_to_dict,
    instance_config,
    save_config,
    validate_config,
)
from court_booker.device_setup import find_mumu_manager
from court_booker.emulator import instance_indexes
from court_booker.errors import EmulatorError, RequestError
from court_booker.events import EventKind

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["settings"])

HIDDEN = (
    "windows_notification",
    "notification_language",
    "zalo_notification",
    "discord_notification",
)
"""Config keys these routes neither show nor change: the notifications are not booking settings
(their own routes have them)."""


class LabelSettings(BaseModel):
    """Accessibility labels of the Vinhomes app, in its language."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    home: str
    utility: str
    continue_: str = Field(alias="continue")
    confirm: str
    confirm_page: str
    prev_month: str
    next_month: str
    pick_date: str
    agree: str
    fully_booked: str
    venue_list: str
    court_list: str
    residents: str
    notice: str
    quota_full: str
    booked_time: str
    booked_place: str
    ticket: str
    processing: str
    registered: str
    login: str
    dont_show_again: str
    home_tab: str
    account_tab: str
    log_out: str
    log_out_yes: str
    cancel_ticket: str
    cancel_question: str


class InstanceSettings(BaseModel):
    """The booking settings of another MuMu instance, which books with its own account."""

    model_config = ConfigDict(extra="forbid")

    mumu_index: int
    slots: list[str]
    subdivision: str
    sport: str
    court: str
    venue_keyword: str
    days: list[int] = []
    """Days of the week the day of play may fall on to book, 0 Monday to 6 Sunday; empty: every
    day."""


class Settings(BaseModel):
    """Every booking setting; the UI changes the slots, subdivision, sport and court, and sends
    the rest back."""

    model_config = ConfigDict(extra="forbid")

    slots: list[str]
    days: list[int] = []
    """Days of the week the first machine books for, as an instance's ``days``."""
    subdivision: str
    """The account's subdivision, ``origami`` or ``bs``; empty leaves it to the account."""
    sport: str
    """What to book: ``tennis``, ``multi``, ``volleyball``, ``table-tennis``, ``basketball``,
    ``football``, ``pickleball`` or ``badminton``."""
    court: str
    wake_at: str
    start_at: str
    venue_keyword: str
    device: str
    adb_path: str
    package: str
    timeout: float
    max_swipes: int
    mumu_manager: str
    mumu_index: int
    boot_timeout: float
    restart_app: bool
    ntp_server: str
    open_retry_seconds: float
    warm_up_seconds: float
    log_dir: str
    next_month_xy: tuple[float, float]
    prev_month_xy: tuple[float, float]
    instances: list[InstanceSettings]
    """Other MuMu instances with all their settings; ``PUT /api/instances/{mumu_index}``
    adds or removes one, this route only changes them."""
    labels: LabelSettings


def settings_of(config: Config) -> dict[str, Any]:
    """Return ``config`` as the settings the app shows: TOML keys, without hidden ones."""
    data = config_to_dict(config)
    for key in HIDDEN:
        data.pop(key)
    # Each instance in full, with the settings it takes from the top of the file.
    data["instances"] = [
        {key: getattr(instance_config(config, table), key) for key in INSTANCE_KEYS}
        for table in config.instances
    ]
    return data


@router.get("/settings", response_model=Settings)
def read_settings(context: Context) -> dict[str, Any]:
    """Read the settings the next run will use."""
    return settings_of(context.config())


@router.put("/settings", response_model=Settings)
def save_settings(context: Context, settings: Settings) -> dict[str, Any]:
    """Check and save the settings; they apply from the next run.

    Invalid settings are refused with every problem listed, and the file is left as it
    was. The file is rewritten without its comments; the hidden keys are kept.
    """
    old = context.config()
    config = config_from_dict({**config_to_dict(old), **settings.model_dump(by_alias=True)})
    problems = validate_config(config)
    if _indexes(config) != _indexes(old):
        problems.append("MuMu instances are added or removed by PUT /api/instances, not here")
    if problems:
        raise InvalidSettingsError(problems)
    before, after = settings_of(old), settings_of(config)
    changed = sorted(key for key in after if after[key] != before[key])
    if changed:
        save_config(config, context.config_path)
        record(context, EventKind.SETTINGS_SAVED, changed=changed)
    return after


class InstanceSwitch(BaseModel):
    """Book with a MuMu instance, or not."""

    enabled: bool


@router.put("/instances/{mumu_index}", response_model=Settings)
def switch_instance(context: Context, mumu_index: int, switch: InstanceSwitch) -> dict[str, Any]:
    """Book with MuMu instance ``mumu_index`` beside the first, or stop.

    On, it gets an ``[[instances]]`` table that takes every setting from the top of the
    file until the app changes them; off, its table goes. No ``enabled`` key is written: a
    runner of an older version refuses keys it does not know. Invalid settings (422)
    leave the file as it was; the first machine's own instance is refused (400).
    """
    old = context.config()
    if mumu_index == old.mumu_index:
        raise RequestError(f"MuMu instance {mumu_index} is the first machine, always used")
    others = [table for table in old.instances if table.get("mumu_index") != mumu_index]
    if switch.enabled:
        if len(others) < len(old.instances):  # on already
            return settings_of(old)
        others.append({"mumu_index": mumu_index})
    elif len(others) == len(old.instances):  # off already
        return settings_of(old)
    config = replace(old, instances=others)
    problems = validate_config(config)
    if problems:
        raise InvalidSettingsError(problems)
    save_config(config, context.config_path)
    record(context, EventKind.SETTINGS_SAVED, changed=["instances"])
    return settings_of(config)


class MumuInstances(BaseModel):
    """The MuMu instances on this PC: each is a machine the app can book with."""

    indexes: list[int]
    """Lowest first; empty when MuMuManager is not found or does not answer."""


@router.get("/mumu-instances", response_model=MumuInstances)
def list_mumu_instances(context: Context) -> MumuInstances:
    """List the MuMu instances MuMuManager knows, the machines the app shows."""
    manager = find_mumu_manager(context.config().mumu_manager)
    if manager is None:
        return MumuInstances(indexes=[])
    try:
        return MumuInstances(indexes=instance_indexes(manager))
    except EmulatorError:  # the app shows its three machines then
        logger.warning("MuMu instances not listed", exc_info=True)
        return MumuInstances(indexes=[])


def _indexes(config: Config) -> list[Any]:
    return [table.get("mumu_index") for table in config.instances]
