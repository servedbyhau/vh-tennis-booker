"""Tests for the Discord webhook client, with the network replaced."""

import json
import logging

import pytest

from court_booker import credentials, discord
from court_booker.discord import (
    DiscordError,
    DiscordUrlError,
    Link,
    Webhook,
    forget_link,
    read_link,
    save_link,
    send_summary,
    webhook_url,
)

URL = "https://discord.com/api/webhooks/123456789/secret-Token_1"
LINK = Link(URL, "Court Booker")


class FakeDiscord:
    """The webhook: answers in turn; the requests it got as ``(method, url, body, type)``."""

    def __init__(self, *answers):
        self.answers = list(answers)
        self.asked = []

    def __call__(self, method, url, body, content_type, timeout):
        assert url.startswith(URL)
        self.asked.append((method, url, body, content_type))
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        status, data = answer
        return status, b"" if data is None else json.dumps(data).encode()

    def json(self, index=-1):
        return json.loads(self.asked[index][2])


def ok(data=None):
    return 200, data or {"id": "1"}


@pytest.mark.parametrize(
    "text",
    [
        URL,
        f" {URL}/ ",
        "https://discordapp.com/api/webhooks/123456789/secret-Token_1",
        "https://ptb.discord.com/api/v10/webhooks/123456789/secret-Token_1",
    ],
)
def test_a_webhook_address_is_read_from_any_discord_domain(text):
    assert webhook_url(text) == URL


@pytest.mark.parametrize(
    "text",
    [
        "secret-token",
        "https://discord.com/channels/1/2",
        "https://example.com/api/webhooks/123456789/secret-Token_1",
        "http://discord.com/api/webhooks/123456789/secret-Token_1",
    ],
)
def test_anything_else_is_no_webhook(text):
    with pytest.raises(DiscordUrlError):
        webhook_url(text)


def test_the_webhook_is_checked_by_its_name():
    api = FakeDiscord(ok({"name": "Court Booker", "channel_id": "5"}))

    assert Webhook(URL, api).check() == "Court Booker"
    method, url, body, _ = api.asked[0]
    assert (method, url, body) == ("GET", URL, None)


@pytest.mark.parametrize("status", [401, 403, 404])
def test_a_webhook_discord_does_not_know_is_told_apart(status):
    api = FakeDiscord((status, {"message": "Unknown Webhook", "code": 10015}))

    with pytest.raises(DiscordUrlError) as raised:
        Webhook(URL, api).check()
    assert "secret" not in str(raised.value)


def test_a_message_is_posted_as_json_mentioning_nobody_and_cut():
    api = FakeDiscord(ok())

    Webhook(URL, api).send_text("x" * 2500)

    method, url, _, content_type = api.asked[0]
    assert (method, url, content_type) == ("POST", f"{URL}?wait=true", "application/json")
    sent = api.json()
    assert len(sent["content"]) == discord.LONGEST_TEXT
    assert sent["allowed_mentions"] == {"parse": []}


def payload_of(body):
    """Return the JSON part of a multipart post."""
    part = body.split(b'name="payload_json"\r\nContent-Type: application/json\r\n\r\n', 1)[1]
    return json.loads(part.split(b"\r\n--", 1)[0])


def test_a_card_carries_the_headline_its_colour_and_the_pictures(tmp_path):
    pictures = []
    for code in ("1234567", "7654321"):
        picture = tmp_path / f"{code}.png"
        picture.write_bytes(b"\x89PNG " + code.encode())
        pictures.append(picture)
    api = FakeDiscord(ok())

    Webhook(URL, api).send_card("✅ T6 11/12 · đặt được 2/2", "**Máy 1 · S6**", "ok", pictures)

    method, url, body, content_type = api.asked[0]
    assert (method, url) == ("POST", f"{URL}?wait=true")
    assert content_type.startswith("multipart/form-data; boundary=")
    payload = payload_of(body)
    assert payload["content"] == "✅ T6 11/12 · đặt được 2/2"
    assert payload["embeds"] == [{"description": "**Máy 1 · S6**", "color": 0x2ECC71}]
    assert payload["allowed_mentions"] == {"parse": []}
    assert b'name="files[0]"; filename="1234567.png"\r\nContent-Type: image/png\r\n\r\n' in body
    assert b'name="files[1]"; filename="7654321.png"' in body
    assert b"\x89PNG 7654321" in body


@pytest.mark.parametrize(("tone", "colour"), [("partial", 0xF1C40F), ("failed", 0xE74C3C)])
def test_the_card_s_colour_tells_the_outcome(tone, colour):
    api = FakeDiscord(ok())

    Webhook(URL, api).send_card("x", "y", tone)

    assert payload_of(api.asked[0][2])["embeds"][0]["color"] == colour


def test_a_post_too_fast_waits_as_told_and_goes_once_more():
    waits = []
    api = FakeDiscord((429, {"retry_after": 1.5, "global": False}), ok())

    Webhook(URL, api, waits.append).send_text("hi")

    assert waits == [1.5]
    assert len(api.asked) == 2


def test_a_long_wait_is_not_waited():
    waits = []
    api = FakeDiscord((429, {"retry_after": 60}))

    with pytest.raises(DiscordError) as raised:
        Webhook(URL, api, waits.append).send_text("hi")
    assert (waits, raised.value.code) == ([], 429)


def test_a_refusal_keeps_discord_s_status():
    with pytest.raises(DiscordError) as raised:
        Webhook(URL, FakeDiscord((500, None))).send_text("hi")
    assert raised.value.code == 500
    assert not isinstance(raised.value, DiscordUrlError)


def test_no_network_never_shows_the_address():
    with pytest.raises(DiscordError) as raised:
        Webhook(URL, FakeDiscord(OSError(f"cannot reach {URL}"))).send_text("hi")
    assert "secret" not in str(raised.value)
    assert raised.value.code is None


def test_the_link_is_kept_in_the_vault_and_forgotten():
    store = credentials.MemoryStore()
    assert read_link(store) is None

    save_link(store, LINK)
    assert read_link(store) == LINK
    assert store.logins[credentials.DISCORD].phone == "Court Booker"
    assert "secret" not in repr(read_link(store))

    forget_link(store)
    assert read_link(store) is None


@pytest.mark.parametrize("secret", ["not json", '{"url": "https://example.com"}'])
def test_an_unreadable_link_reads_as_none(caplog, secret):
    store = credentials.MemoryStore()
    store.save(credentials.DISCORD, credentials.Login("Court Booker", secret))

    assert read_link(store) is None
    assert "Discord link could not be read" in caplog.text


def test_the_link_has_a_vault_name_of_its_own(monkeypatch):
    monkeypatch.delenv(credentials.HOME_ENV, raising=False)

    assert credentials.target(credentials.DISCORD) == "CourtBooker/discord"


def test_a_summary_that_fails_only_logs(caplog):
    api = FakeDiscord((500, None))

    with caplog.at_level(logging.WARNING):
        assert send_summary(LINK, "✅ T6 11/12 · đặt được 2/2", "x", "ok", (), api) is False
    assert "Discord message not sent" in caplog.text
    assert "secret" not in caplog.text


def test_a_summary_leaves_out_pictures_gone_from_the_folder(tmp_path):
    kept, gone = tmp_path / "1.png", tmp_path / "2.png"
    kept.write_bytes(b"png")
    api = FakeDiscord(ok())

    assert send_summary(LINK, "h", "t", "ok", [kept, gone], api) is True
    body = api.asked[0][2]
    assert b'filename="1.png"' in body
    assert b"2.png" not in body


def test_a_summary_refused_with_its_pictures_goes_without_them(tmp_path):
    picture = tmp_path / "1.png"
    picture.write_bytes(b"png")
    api = FakeDiscord((413, {"message": "Request entity too large"}), ok())

    assert send_summary(LINK, "h", "t", "ok", [picture], api) is True
    assert [b"1.png" in body for _, _, body, _ in api.asked] == [True, False]


def test_an_unknown_webhook_is_not_tried_again(tmp_path):
    picture = tmp_path / "1.png"
    picture.write_bytes(b"png")
    api = FakeDiscord((404, {"message": "Unknown Webhook"}))

    assert send_summary(LINK, "h", "t", "ok", [picture], api) is False
    assert len(api.asked) == 1
