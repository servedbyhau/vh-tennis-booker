"""Discord routes: the user's webhook linked, switched on or off, tried and unlinked.

The webhook's address comes in once, when linking, and is never answered back: the routes only
tell whether a link is saved and the name Discord shows for the webhook.
"""

# No `from __future__ import annotations`: FastAPI and Pydantic read the annotations at run
# time.
from dataclasses import replace
from typing import Optional

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, Field

from court_booker import credentials, discord, notify
from court_booker.api.activity import record
from court_booker.api.context import AppContext, Context
from court_booker.api.errors import DiscordUnlinkedError
from court_booker.config import save_config
from court_booker.events import EventKind

router = APIRouter(prefix="/api", tags=["discord"])


class DiscordState(BaseModel):
    """Whether a run's outcome and tickets go to Discord, and through which webhook."""

    linked: bool
    """A webhook is saved."""
    name: Optional[str] = None
    """The name Discord shows for the webhook, once linked."""
    enabled: bool
    """Sending is on; it sends only once linked too."""


class DiscordLinkRequest(BaseModel):
    """The address of the user's webhook, as Discord copied it."""

    model_config = ConfigDict(extra="forbid")

    url: str = Field(min_length=8, max_length=300)


class DiscordSwitch(BaseModel):
    """Sending to Discord on or off."""

    model_config = ConfigDict(extra="forbid")

    enabled: bool


def discord_state(context: AppContext) -> DiscordState:
    """Return what is saved: the link in Windows' vault, the switch in the config."""
    link = discord.read_link(credentials.default_store())
    return DiscordState(
        linked=link is not None,
        name=None if link is None else link.name,
        enabled=context.config().discord_notification,
    )


def switch(context: AppContext, enabled: bool) -> None:
    """Save the switch when it changes, and record so."""
    old = context.config()
    if old.discord_notification != enabled:
        save_config(replace(old, discord_notification=enabled), context.config_path)
        record(context, EventKind.SETTINGS_SAVED, changed=["discord_notification"])


@router.get("/discord", response_model=DiscordState)
def read_discord(context: Context) -> DiscordState:
    """Read whether runs send to Discord, and through which webhook."""
    return discord_state(context)


@router.post("/discord/link", response_model=DiscordState)
def link_discord(context: Context, request: DiscordLinkRequest) -> DiscordState:
    """Link the webhook at ``url`` and switch sending on.

    Posts a message in the saved language first; only a webhook that posted it is saved. An
    address that is no webhook, or one Discord does not know, answers 400 ``discord_url``; any
    other failure 503 ``discord``.
    """
    webhook = discord.Webhook(request.url)
    name = webhook.check()
    webhook.send_text(notify.format_chat_test(context.config().notification_language))
    discord.save_link(credentials.default_store(), discord.Link(webhook.url, name))
    record(context, EventKind.SETTINGS_SAVED, changed=["discord_link"])
    switch(context, True)
    return discord_state(context)


@router.put("/discord", response_model=DiscordState)
def switch_discord(context: Context, request: DiscordSwitch) -> DiscordState:
    """Switch sending to Discord on or off; it applies from the next run."""
    switch(context, request.enabled)
    return discord_state(context)


@router.delete("/discord", status_code=204, response_class=Response)
def unlink_discord(context: Context) -> Response:
    """Forget the webhook; nothing is sent to Discord until linked again."""
    discord.forget_link(credentials.default_store())
    record(context, EventKind.SETTINGS_SAVED, changed=["discord_link"])
    return Response(status_code=204)


@router.post("/discord/test", status_code=204, response_class=Response)
def test_discord(context: Context) -> Response:
    """Post a sample message through the linked webhook, whether sending is on or not.

    Without a link 409 ``discord_unlinked``; a message Discord did not take 503 ``discord``,
    and 400 ``discord_url`` when the webhook was deleted since.
    """
    link = discord.read_link(credentials.default_store())
    if link is None:
        raise DiscordUnlinkedError("No Discord webhook is linked")
    language = context.config().notification_language
    discord.Webhook(link.url).send_text(notify.format_chat_test(language))
    return Response(status_code=204)
