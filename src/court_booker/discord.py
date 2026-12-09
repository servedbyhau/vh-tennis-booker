"""Send the outcome of a run and its tickets to the user's Discord, through a channel's webhook.

The user makes a webhook in a channel of their own Discord server (the channel's settings,
Integrations, Webhooks) and copies its address. Unlike a Zalo bot, a webhook needs no message
first: it posts to its channel whenever asked. The address holds the webhook's secret, so it
is kept in Windows' vault (:func:`save_link`), never in ``config.toml``, a log or an answer of
the backend, and no address is ever logged.

A run sends one message once all its machines are done and saved (:func:`send_summary`): a
headline, all a phone's notification shows, then a card whose colour tells the outcome, a
block per machine, and the pictures of the tickets booked. Sending never costs a booking: a
failure only logs. Docs: https://discord.com/developers/docs/resources/webhook (2026-12-09).
"""

from __future__ import annotations

import json
import logging
import mimetypes
import re
import time
import urllib.error
import urllib.request
import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Optional

from court_booker import __version__
from court_booker.credentials import DISCORD, CredentialStore, Login
from court_booker.errors import CourtBookerError

logger = logging.getLogger(__name__)

WEBHOOK_URL = re.compile(
    r"https://(?:(?:canary|ptb)\.)?discord(?:app)?\.com/api(?:/v\d+)?"
    r"/webhooks/(?P<id>\d+)/(?P<token>[\w-]+)/?"
)
"""A webhook's address as Discord copies it, from any of its domains."""
API_URL = "https://discord.com/api/webhooks/{id}/{token}"
USER_AGENT = f"CourtBooker/{__version__}"
"""Discord turns away requests with urllib's own User-Agent."""
TIMEOUT = 20.0
"""Seconds a request may take; a picture is about 100 KB."""
LONGEST_TEXT = 2000
"""Characters of a message Discord takes."""
LONGEST_CARD = 4096
"""Characters of a card's text Discord takes."""
MOST_PICTURES = 10
"""Files one message may carry."""
COLOURS = {"ok": 0x2ECC71, "partial": 0xF1C40F, "failed": 0xE74C3C}
"""The card's colour by outcome: green, yellow, red."""
TOO_MANY = 429
"""Discord's answer when a webhook posts too fast (about 5 posts in 2 s); it says when to retry."""
LONGEST_RETRY_WAIT = 10.0
"""Seconds a post waits once to retry after 429; a longer wait drops it."""
_BAD_WEBHOOK = (401, 403, 404)
"""A webhook Discord does not know: deleted, its secret reset, or a mistyped address."""

Request = Callable[[str, str, Optional[bytes], str, float], "tuple[int, bytes]"]
"""Send a request (method, address, body, content type, timeout); return status and body."""


class DiscordError(CourtBookerError):
    """Discord did not take the request: no network, or it refused it (``code``)."""

    def __init__(self, message: str, code: int | None = None) -> None:
        super().__init__(message)
        self.code = code


class DiscordUrlError(DiscordError):
    """Not a webhook's address, or one Discord does not know (deleted, or its secret reset)."""


@dataclass(frozen=True)
class Link:
    """The user's webhook and the name Discord shows for it; the address never in a repr."""

    url: str = field(repr=False)
    name: str


def http_request(
    method: str, url: str, body: bytes | None, content_type: str, timeout: float
) -> tuple[int, bytes]:
    """Send a request to ``url``; an HTTP error answers its status, only no network raises."""
    headers = {"User-Agent": USER_AGENT}
    if body is not None:
        headers["Content-Type"] = content_type
    request = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as error:
        with error:
            return error.code, error.read()


def webhook_url(text: str) -> str:
    """Return the address of the webhook ``text`` names, on discord.com.

    Raises :class:`DiscordUrlError` when ``text`` is not a webhook's address.
    """
    found = WEBHOOK_URL.fullmatch(text.strip())
    if found is None:
        raise DiscordUrlError("Not the address of a Discord webhook")
    return API_URL.format(id=found["id"], token=found["token"])


class Webhook:
    """One webhook, by its address."""

    def __init__(
        self,
        url: str,
        request: Request | None = None,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._url = webhook_url(url)
        self._request = request or http_request
        self._sleep = sleep

    def __repr__(self) -> str:
        return "Webhook(url=…)"

    @property
    def url(self) -> str:
        """Return the webhook's address, as Discord's own domain writes it."""
        return self._url

    def check(self) -> str:
        """Return the webhook's name; raise :class:`DiscordUrlError` for an unknown one."""
        answer = self._send("GET", self._url, None, "")
        return str(answer.get("name") or "") if isinstance(answer, dict) else ""

    def send_text(self, text: str) -> None:
        """Post ``text`` to the webhook's channel, cut to what Discord takes."""
        body = json.dumps(_message(text), ensure_ascii=False).encode("utf-8")
        self._send("POST", self._post_url(), body, "application/json")

    def send_card(self, headline: str, text: str, tone: str, pictures: Sequence[Path] = ()) -> None:
        """Post ``headline`` above a card of ``text`` coloured by ``tone``, with ``pictures``."""
        card: dict[str, object] = {"description": _cut(text, LONGEST_CARD)}
        if tone in COLOURS:
            card["color"] = COLOURS[tone]
        payload = {**_message(headline), "embeds": [card]}
        boundary = uuid.uuid4().hex
        parts = [
            (
                f'--{boundary}\r\nContent-Disposition: form-data; name="payload_json"\r\n'
                f"Content-Type: application/json\r\n\r\n"
                f"{json.dumps(payload, ensure_ascii=False)}\r\n"
            ).encode()
        ]
        for index, picture in enumerate(pictures[:MOST_PICTURES]):
            kind = mimetypes.guess_type(picture.name)[0] or "image/png"
            parts.append(
                (
                    f'--{boundary}\r\nContent-Disposition: form-data; name="files[{index}]"; '
                    f'filename="{picture.name}"\r\nContent-Type: {kind}\r\n\r\n'
                ).encode()
                + picture.read_bytes()
                + b"\r\n"
            )
        parts.append(f"--{boundary}--\r\n".encode())
        self._send(
            "POST", self._post_url(), b"".join(parts), f"multipart/form-data; boundary={boundary}"
        )

    def _post_url(self) -> str:
        """Return the address to post to; ``wait`` makes Discord answer whether it posted."""
        return f"{self._url}?wait=true"

    def _send(self, method: str, url: str, body: bytes | None, content_type: str) -> object:
        """Send the request, once more after a short 429; return the answer or raise."""
        status, data = self._once(method, url, body, content_type)
        if status == TOO_MANY:
            wait = _retry_after(data)
            if wait is not None and wait <= LONGEST_RETRY_WAIT:
                self._sleep(wait)
                status, data = self._once(method, url, body, content_type)
        if 200 <= status < 300:
            return data
        code = data.get("code") if isinstance(data, dict) else None
        detail = str(data.get("message") if isinstance(data, dict) else "")[:200]
        detail = detail or f"HTTP {status}"
        if status in _BAD_WEBHOOK:
            raise DiscordUrlError(f"Discord knows no such webhook ({status} {code})", status)
        raise DiscordError(f"Discord refused the {method} ({status} {code}): {detail}", status)

    def _once(
        self, method: str, url: str, body: bytes | None, content_type: str
    ) -> tuple[int, object]:
        """Send the request once; return its status and its JSON (``{}`` when none)."""
        try:
            status, answer = self._request(method, url, body, content_type, TIMEOUT)
        except OSError as error:  # no network, or no answer in time; the address holds the secret
            raise DiscordError(f"Discord did not answer: {type(error).__name__}") from None
        try:
            data = json.loads(answer.decode("utf-8")) if answer else {}
        except ValueError:
            data = {}
        return status, data


def _message(text: str) -> dict[str, object]:
    """Return a message of ``text`` that mentions nobody, cut to :data:`LONGEST_TEXT`."""
    return {"content": _cut(text, LONGEST_TEXT), "allowed_mentions": {"parse": []}}


def _cut(text: str, longest: int) -> str:
    """Return ``text`` cut to ``longest`` characters."""
    return text if len(text) <= longest else text[: longest - 1] + "…"


def _retry_after(data: object) -> float | None:
    """Return the seconds a 429 says to wait, or ``None`` when it says none."""
    wait = data.get("retry_after") if isinstance(data, dict) else None
    return float(wait) if isinstance(wait, (int, float)) and wait >= 0 else None


def read_link(store: CredentialStore) -> Link | None:
    """Return the webhook saved in ``store``; ``None`` when none is, or it is unreadable."""
    saved = store.read(DISCORD)
    if saved is None:
        return None
    try:
        return Link(webhook_url(str(json.loads(saved.password)["url"])), saved.phone)
    except (ValueError, KeyError, TypeError, DiscordError):
        logger.warning("The saved Discord link could not be read")
        return None


def save_link(store: CredentialStore, link: Link) -> None:
    """Keep ``link`` in ``store``: the webhook's name as the user name, its address the secret."""
    store.save(DISCORD, Login(link.name, json.dumps({"url": link.url})))


def forget_link(store: CredentialStore) -> None:
    """Remove the saved link; nothing is sent to Discord from then on."""
    store.delete(DISCORD)


def send_summary(
    link: Link,
    headline: str,
    text: str,
    tone: str,
    pictures: Sequence[Path] = (),
    request: Request | None = None,
) -> bool:
    """Post a run's one message; log and return ``False`` on failure.

    A message Discord refused with its pictures goes once more without them, so the outcome
    comes all the same.
    """
    try:
        webhook = Webhook(link.url, request)
        present = [picture for picture in pictures if picture.is_file()][:MOST_PICTURES]
        try:
            webhook.send_card(headline, text, tone, present)
        except DiscordError as error:
            if not present or isinstance(error, DiscordUrlError):
                raise
            logger.warning("Discord message with pictures not sent (%s); sending it alone", error)
            webhook.send_card(headline, text, tone)
            present = []
    except DiscordError as error:
        logger.warning("Discord message not sent: %s", error)
        return False
    except Exception:  # reporting never costs anything
        logger.warning("Discord message not sent", exc_info=True)
        return False
    logger.info("Discord message sent with %d picture(s)", len(present))
    return True
