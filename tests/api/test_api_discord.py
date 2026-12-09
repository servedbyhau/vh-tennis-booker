"""Tests for the Discord routes, with the webhook replaced: no request leaves the PC."""

import json

import pytest

from court_booker import credentials, discord, history_read
from court_booker.config import Config, load_config, save_config
from court_booker.discord import Link, read_link, save_link

URL = "https://discord.com/api/webhooks/123456789/secret-Token_1"


class FakeDiscord:
    """The webhook by method: each answers ``(status, data)``; the calls as ``(method, body)``."""

    def __init__(self):
        self.answers = {
            "GET": (200, {"name": "Court Booker", "channel_id": "5"}),
            "POST": (200, {"id": "1"}),
        }
        self.calls = []

    def __call__(self, method, url, body, content_type, timeout):
        self.calls.append((method, None if body is None else json.loads(body)))
        status, data = self.answers[method]
        return status, json.dumps(data).encode()


@pytest.fixture
def api(monkeypatch):
    fake = FakeDiscord()
    monkeypatch.setattr(discord, "http_request", fake)
    return fake


def steps(context):
    connection = history_read.open_read_only(context.data.database)
    found = history_read.list_events(connection)
    connection.close()
    return [step["data"]["changed"] for step in found]


def test_nothing_is_linked_at_first(client, context):
    assert client.get("/api/discord").json() == {"linked": False, "name": None, "enabled": True}
    assert not context.config_path.exists()


def test_linking_checks_the_webhook_and_posts_through_it(client, context, api, saved_logins):
    save_config(Config(discord_notification=False), context.config_path)

    response = client.post("/api/discord/link", json={"url": f" {URL} "})

    assert response.json() == {"linked": True, "name": "Court Booker", "enabled": True}
    assert "secret" not in response.text
    assert [method for method, _ in api.calls] == ["GET", "POST"]
    assert api.calls[1][1]["content"].startswith("Court Booker đã kết nối.")
    assert read_link(saved_logins) == Link(URL, "Court Booker")
    assert load_config(context.config_path).discord_notification is True
    assert steps(context) == [["discord_notification"], ["discord_link"]]  # newest first


def test_an_address_that_is_no_webhook_asks_nothing(client, context, api, saved_logins):
    response = client.post("/api/discord/link", json={"url": "https://discord.com/channels/1/2"})

    assert (response.status_code, response.json()["error"]) == (400, "discord_url")
    assert api.calls == []
    assert read_link(saved_logins) is None


@pytest.mark.parametrize(
    ("method", "answer", "status", "error"),
    [
        ("GET", (404, {"message": "Unknown Webhook", "code": 10015}), 400, "discord_url"),
        ("POST", (500, {"message": "Internal error"}), 503, "discord"),
    ],
)
def test_a_link_that_failed_saves_nothing(
    client, context, api, saved_logins, method, answer, status, error
):
    api.answers[method] = answer

    response = client.post("/api/discord/link", json={"url": URL})

    assert (response.status_code, response.json()["error"]) == (status, error)
    assert "secret" not in response.text
    assert read_link(saved_logins) is None
    assert not context.config_path.exists()


def test_no_network_answers_503(client, monkeypatch):
    def offline(method, url, body, content_type, timeout):
        raise OSError("no network")

    monkeypatch.setattr(discord, "http_request", offline)

    response = client.post("/api/discord/link", json={"url": URL})

    assert (response.status_code, response.json()["error"]) == (503, "discord")


def test_the_switch_reaches_the_file(client, context, saved_logins):
    save_link(saved_logins, Link(URL, "Court Booker"))

    response = client.put("/api/discord", json={"enabled": False})

    assert response.json() == {"linked": True, "name": "Court Booker", "enabled": False}
    assert load_config(context.config_path).discord_notification is False
    assert steps(context) == [["discord_notification"]]


def test_unlinking_forgets_the_webhook(client, context, saved_logins):
    save_link(saved_logins, Link(URL, "Court Booker"))

    assert client.delete("/api/discord").status_code == 204

    assert saved_logins.read(credentials.DISCORD) is None
    assert client.get("/api/discord").json()["linked"] is False


def test_a_test_message_goes_through_the_linked_webhook(client, context, api, saved_logins):
    save_link(saved_logins, Link(URL, "Court Booker"))
    save_config(Config(notification_language="en"), context.config_path)

    assert client.post("/api/discord/test").status_code == 204

    ((method, body),) = api.calls
    assert method == "POST"
    assert body["content"].startswith("Court Booker is linked.")


def test_a_test_without_a_link_answers_409(client):
    response = client.post("/api/discord/test")

    assert (response.status_code, response.json()["error"]) == (409, "discord_unlinked")
