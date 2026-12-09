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
    send_report,
    send_tickets,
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


def test_a_picture_is_posted_as_a_file(tmp_path):
    picture = tmp_path / "1234567.png"
    picture.write_bytes(b"\x89PNG picture")
    api = FakeDiscord(ok())

    Webhook(URL, api).send_photo(picture, "S6 · 30/11")

    _, _, body, content_type = api.asked[0]
    assert content_type.startswith("multipart/form-data; boundary=")
    assert '"content": "S6 · 30/11"'.encode() in body
    assert b'name="files[0]"; filename="1234567.png"\r\nContent-Type: image/png\r\n\r\n' in body
    assert b"\x89PNG picture" in body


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


def test_a_report_that_fails_only_logs(caplog):
    api = FakeDiscord((500, None))

    with caplog.at_level(logging.WARNING):
        assert send_report(LINK, "Đặt sân 30/11: 2/2 thành công", api) is False
    assert "Discord message not sent" in caplog.text
    assert "secret" not in caplog.text


def test_a_report_is_sent():
    api = FakeDiscord(ok())

    assert send_report(LINK, "Đặt sân", api) is True
    assert api.json()["content"] == "Đặt sân"


def test_a_picture_that_fails_costs_no_other(tmp_path):
    pictures = [(tmp_path / f"{code}.png", f"Mã vé {code}") for code in ("1", "2", "3")]
    for picture, _ in pictures:
        picture.write_bytes(b"png")
    pictures[1][0].unlink()  # gone from the folder
    api = FakeDiscord(ok(), (500, None))

    assert send_tickets(LINK, pictures, api) == 1
    assert len(api.asked) == 2
