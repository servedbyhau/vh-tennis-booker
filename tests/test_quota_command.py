"""``court-booker quota`` with a fake device: what it reads and reports."""

import json
import sqlite3
import subprocess
from datetime import date, datetime

import pytest

from court_booker import cli, machine_task, quota_command
from court_booker.errors import DeviceConnectionError, LockHeldError
from court_booker.quota import Quota


class At(datetime):
    """The time of day the command runs at, 10:00 unless set."""

    moment = datetime(2026, 11, 24, 10, 0)

    @classmethod
    def now(cls, tz=None):
        return cls.moment


class FakeDevice:
    connected = True
    hung = False

    def close(self):
        pass


class FakeSupervisor:
    def __init__(self, config, driver, report):
        self.config = config
        self.device = FakeDevice()
        made.append(self)

    def prepare(self, booker, deadline):
        # The login the app is brought up with: the first account's, then after a repair.
        login = booker._login_for()
        self.logins = [*getattr(self, "logins", []), None if login is None else login.phone]


made = []


@pytest.fixture
def command(monkeypatch, tmp_path):
    """Run ``court-booker quota`` with a fake device; return its exit code."""
    made.clear()
    monkeypatch.setattr(machine_task, "datetime", At)
    monkeypatch.setattr(quota_command, "datetime", At)
    monkeypatch.setattr(machine_task, "Supervisor", FakeSupervisor)
    monkeypatch.setattr(machine_task, "_mumu_off", lambda config: False)
    reads = []

    def read_quotas(booker, play_date, moment, report, account_id=None, seen=None, expected=None):
        reads.append((play_date, moment, account_id))
        return run.found

    monkeypatch.setattr(quota_command, "read_quotas", read_quotas)

    def run(*argv):
        return cli.main(["quota", "--config", str(tmp_path / "missing.toml"), *argv])

    run.reads = reads
    run.found = [Quota("Sân Tennis", "2026-11", 3, "2026-11-27", 0, 0)]
    return run


def events(data_home):
    with sqlite3.connect(data_home / "booker.db") as db:
        rows = db.execute("SELECT kind, data FROM events").fetchall()
    return [(kind, json.loads(data)) for kind, data in rows]


def test_the_quota_is_read_for_the_day_the_next_run_books(command, data_home, monkeypatch):
    assert command("--instance", "0") == cli.EXIT_OK

    ((day, moment, account),) = command.reads
    # At 10:00 the next run is tomorrow's, for the day after it.
    assert (day, moment, account) == (date(2026, 11, 27), "asked", None)
    assert made[0].config.mumu_index == 0

    monkeypatch.setattr(At, "moment", datetime(2026, 11, 24, 5, 30))
    command()
    assert command.reads[-1][0] == date(2026, 11, 26)  # before the opening: today's


@pytest.fixture
def told(monkeypatch):
    """The warnings that the next run has too few left: (left, MuMu instance)."""
    found = []
    monkeypatch.setattr(
        cli,
        "tell_short_quota",
        lambda config, quota, left, holder, instance: found.append((left, instance)),
    )
    return found


def test_the_evening_warns_when_the_next_run_has_too_few_left(command, told, monkeypatch):
    monkeypatch.setattr(At, "moment", datetime(2026, 11, 24, 21, 5))
    command.found = [Quota("Sân Tennis", "2026-11", 7, "2026-11-27", 0, 0)]

    assert command("--evening") == cli.EXIT_OK

    assert command.reads == [(date(2026, 11, 27), "evening", None)]
    assert told == [(1, 0)]  # one left for the two slots of the default config


@pytest.mark.parametrize(
    ("used", "days", "warned"),
    [
        (6, "", False),  # two left for two slots
        (7, "days = [0]\n", False),  # the next run (a Friday) books nothing
    ],
)
def test_the_evening_warns_of_nothing_else(
    command, told, monkeypatch, tmp_path, used, days, warned
):
    monkeypatch.setattr(At, "moment", datetime(2026, 11, 24, 21, 5))
    (tmp_path / "missing.toml").write_text(days, encoding="utf-8")
    command.found = [Quota("Sân Tennis", "2026-11", used, "2026-11-27", 0, 0)]

    assert command("--evening") == cli.EXIT_OK

    assert told == []


def test_a_read_when_asked_warns_of_nothing(command, told, monkeypatch):
    command.found = [Quota("Sân Tennis", "2026-11", 8, "2026-11-27", 0, 0)]

    assert command() == cli.EXIT_OK

    assert told == []


class Finished:
    def __init__(self, returncode):
        self.returncode = returncode


@pytest.fixture
def book(data_home, saved_logins):
    """Add a customer's account with ``phone``, attached to MuMu ``device``; return its id."""
    from court_booker.credentials import Login
    from court_booker.customers import CustomerBook
    from court_booker.history import connect

    data_home.mkdir(parents=True, exist_ok=True)

    def add(phone, device=None, login=True):
        db = connect(data_home / "booker.db")
        try:
            customers = CustomerBook(db, saved_logins)
            account = customers.add_account(customers.add_customer(phone).id, Login(phone, "x"))
            if device is not None:
                customers.attach(account.id, device)
            if not login:
                saved_logins.delete(account.id)
            return account.id
        finally:
            db.close()

    return add


def read_before(data_home, account_id, used, month="2026-11", pending=None):
    """Record a quota read of the account's tennis, ``used`` of 8 in ``month``, ``pending`` of
    them that may still be cancelled (none recorded, as before it was)."""
    from court_booker.events import EventKind, Reporter
    from court_booker.history import History, connect

    store = History(connect(data_home / "booker.db"))
    Reporter(store)(
        EventKind.QUOTA_READ,
        account_id=account_id,
        utility="Sân Tennis",
        month=month,
        used=used,
        month_limit=8,
        sport="tennis",
        **({} if pending is None else {"pending": pending}),
    )
    store.close()


def data_folder_path(tmp_path):
    """The database the tests' data folder holds (``conftest``'s ``COURT_BOOKER_HOME``)."""
    from court_booker.paths import data_folder

    return data_folder().database


@pytest.fixture
def evening(tmp_path, monkeypatch):
    """Run ``court-booker evening`` at 21:05 with three machines; record the one command."""
    monkeypatch.setattr(quota_command, "datetime", At)
    monkeypatch.setattr(At, "moment", datetime(2026, 11, 24, 21, 5))
    config = tmp_path / "config.toml"
    config.write_text(
        "mumu_index = 0\n[[instances]]\nmumu_index = 1\n[[instances]]\nmumu_index = 2\n",
        encoding="utf-8",
    )
    calls = []

    def go(exit_code=0, fails=None, args=()):
        """``fails``: how many passes each account fails, as ``quota`` reports it."""
        from court_booker.events import EventKind, Reporter
        from court_booker.history import History, connect

        failing = dict(fails or {})

        def run(command, **kwargs):
            calls.append((command, kwargs["timeout"]))
            if exit_code is None:
                raise subprocess.TimeoutExpired(command, kwargs["timeout"])
            named = [command[i + 1] for i, part in enumerate(command) if part == "--account"]
            store = History(connect(data_folder_path(tmp_path)))
            report = Reporter(store)
            code = exit_code
            for account in named:
                if failing.get(account, 0) > 0:
                    failing[account] -= 1
                    report(EventKind.QUOTA_NOT_READ, account_id=account, reason="frozen")
                    code = code or 1
                elif exit_code == 0:
                    report(EventKind.QUOTA_READ, account_id=account, utility="Sân Tennis")
            store.close()
            return Finished(code)

        argv = ["--config", str(config), *args]
        return quota_command.evening(argv, run=run, engine=["e"])

    go.calls = calls
    go.base = ["e", "quota", "--config", str(config.resolve()), "--evening"]
    return go


def test_the_evening_reads_every_account_on_the_check_machine_alone(evening, book, data_home):
    first = book("0900000001", device=0)
    third = book("0900000003", device=2)
    second = book("0900000002", device=1)
    unread = book("0900000004")
    used_up = book("0900000005")
    read_before(data_home, used_up, 8, pending=0)
    some_left = book("0900000006")
    read_before(data_home, some_left, 6)
    older = book("0900000007")
    read_before(data_home, older, 8, month="2026-10")  # says nothing of November
    book("0900000008", login=False)  # cannot be logged in
    held = book("0900000009")
    read_before(data_home, held, 8, pending=2)  # a ticket may still be cancelled
    read_before_pending = book("0900000010")
    read_before(data_home, read_before_pending, 8)  # read before pending was recorded

    assert evening() == 0

    # One task, on the first machine (no --instance): the machines' accounts in the machines'
    # order, then the customers' not known to have used the month up for good.
    ((command, timeout),) = evening.calls
    accounts = [first, second, third, unread, some_left, older, held, read_before_pending]
    assert command == [*evening.base, *(part for one in accounts for part in ("--account", one))]
    assert timeout == machine_task.PREPARE_SECONDS * 3 + quota_command.ACCOUNT_SECONDS * 8


def test_without_accounts_the_evening_reads_the_check_machine_as_it_is(evening):
    assert evening() == 0

    assert evening.calls == [
        (evening.base, machine_task.PREPARE_SECONDS * 3 + quota_command.ACCOUNT_SECONDS)
    ]


@pytest.mark.parametrize("exit_code", [1, 5, None])
def test_an_evening_not_read_through_fails(evening, book, exit_code):
    book("0900000001", device=0)

    assert evening(exit_code) == 1


def test_cli_dispatches_the_evening(monkeypatch):
    seen = []
    monkeypatch.setattr(quota_command, "evening", lambda argv: seen.append(argv) or 0)

    assert cli.main(["evening", "--config", "x.toml"]) == 0
    assert seen == [["--config", "x.toml"]]


def test_a_page_not_read_far_enough_fails_the_command(command, data_home):
    command.found = None

    assert command() == cli.EXIT_ROUND_FAILED

    (failed,) = [data for kind, data in events(data_home) if kind == "quota_not_read"]
    assert "not read whole" in failed["reason"]


def test_no_quota_read_in_the_quiet_time(command, data_home, monkeypatch):
    monkeypatch.setattr(At, "moment", datetime(2026, 11, 24, 5, 50))

    assert command() == cli.EXIT_BAD_REQUEST
    assert made == []
    ((kind, data),) = events(data_home)
    assert kind == "quota_not_read"
    assert "No quota from 05:45" in data["reason"]


def test_a_machine_busy_with_a_run_reads_nothing(command, monkeypatch):
    def busy(self, trigger):
        raise LockHeldError("Another run is in progress")

    monkeypatch.setattr(machine_task.RunLock, "acquire", busy)

    assert command() == cli.EXIT_BUSY
    assert command.reads == []


@pytest.fixture
def accounts(data_home, saved_logins):
    """The machine's own account on MuMu 0 and a customer's on no machine: (own, guest) ids."""
    from court_booker.credentials import Login
    from court_booker.customers import CustomerBook
    from court_booker.history import connect

    data_home.mkdir(parents=True, exist_ok=True)
    db = connect(data_home / "booker.db")
    book = CustomerBook(db, saved_logins)
    own = book.add_account(book.add_customer("An").id, Login("0900000011", "x"), "Căn A")
    book.attach(own.id, 0)
    guest = book.add_account(book.add_customer("Bình").id, Login("0900000022", "y"), "Căn B")
    db.close()
    return own.id, guest.id


@pytest.fixture
def switched(monkeypatch):
    """The logins the check machine logged in again after its task."""
    found = []

    def switch(booker, login_for):
        found.append(login_for())

    monkeypatch.setattr(machine_task.Booker, "switch_account", switch)
    return found


def test_another_account_is_read_on_the_check_machine(command, accounts, switched):
    _, guest = accounts

    assert command("--account", guest) == cli.EXIT_OK

    assert [account for _, _, account in command.reads] == [guest]
    assert [login.phone for login in switched] == ["0900000011"]  # its own again


def test_the_machine_s_own_account_is_read_without_a_switch(command, accounts, switched):
    own, _ = accounts

    assert command("--account", own) == cli.EXIT_OK

    assert [account for _, _, account in command.reads] == [own]
    assert switched == []


def test_without_an_account_of_its_own_the_check_machine_reads_and_stays_logged_in(
    command, accounts, saved_logins, switched, capsys
):
    _, guest = accounts
    saved_logins.delete(0)

    assert command("--account", guest) == cli.EXIT_OK
    assert [account for _, _, account in command.reads] == [guest]
    assert switched == []  # nothing to log in again: it books nothing (cli.idle_machines)
    assert "MuMu 0 has no account of its own: the last one stays logged in" in (
        capsys.readouterr().out
    )


def test_an_account_without_a_saved_login_is_not_read(command, accounts, saved_logins):
    _, guest = accounts
    saved_logins.delete(guest)

    assert command("--account", guest) == cli.EXIT_BAD_REQUEST
    assert command.reads == []


def test_a_read_that_fails_still_logs_the_own_account_in(command, accounts, switched):
    _, guest = accounts
    command.found = None  # the page was not read far enough

    assert command("--account", guest) == cli.EXIT_ROUND_FAILED
    assert [login.phone for login in switched] == ["0900000011"]


def test_a_failed_switch_back_only_logs(command, accounts, monkeypatch, capsys):
    _, guest = accounts

    def fail(booker, login_for):
        raise machine_task.CourtBookerError("the login screen did not show")

    monkeypatch.setattr(machine_task.Booker, "switch_account", fail)

    assert command("--account", guest) == cli.EXIT_OK
    assert "MuMu 0 is left with another account logged in" in capsys.readouterr().out


@pytest.fixture
def third(data_home, saved_logins, accounts):
    """A third customer's account, on no machine; its id."""
    from court_booker.credentials import Login
    from court_booker.customers import CustomerBook
    from court_booker.history import connect

    db = connect(data_home / "booker.db")
    book = CustomerBook(db, saved_logins)
    account = book.add_account(book.add_customer("Chi").id, Login("0900000033", "z"), "Căn C")
    db.close()
    return account.id


def test_several_accounts_are_read_in_one_go_the_own_first(command, accounts, third, switched):
    own, guest = accounts

    assert command("--account", guest, "--account", own, "--account", third) == cli.EXIT_OK

    assert [account for _, _, account in command.reads] == [own, guest, third]
    # Each other account logged in in turn, then the machine's own again.
    assert [login.phone for login in switched] == ["0900000022", "0900000033", "0900000011"]


def test_an_account_not_read_is_told_and_the_next_one_read(
    command, accounts, third, switched, monkeypatch, data_home
):
    _, guest = accounts
    read = []

    def read_quotas(booker, play_date, moment, report, account_id=None, seen=None, expected=None):
        read.append(account_id)
        return None if account_id == guest else command.found

    monkeypatch.setattr(quota_command, "read_quotas", read_quotas)

    assert command("--account", guest, "--account", third) == cli.EXIT_ROUND_FAILED

    assert read == [guest, third]
    failed = [data for kind, data in events(data_home) if kind == "quota_not_read"]
    assert [data["account_id"] for data in failed] == [guest]
    assert [login.phone for login in switched] == ["0900000033", "0900000011"]


def test_a_task_refused_tells_every_account(command, accounts, third, saved_logins, data_home):
    _, guest = accounts
    saved_logins.delete(third)

    assert command("--account", guest, "--account", third) == cli.EXIT_BAD_REQUEST

    assert command.reads == []
    failed = [data for kind, data in events(data_home) if kind == "quota_not_read"]
    assert [data["account_id"] for data in failed] == [guest, third]


def test_too_many_accounts_are_refused(command, accounts, switched):
    many = [arg for number in range(51) for arg in ("--account", f"{number:032x}")]

    assert command(*many) == cli.EXIT_BAD_REQUEST
    assert command.reads == []


def test_a_task_stopped_by_the_user_reads_no_more_and_logs_its_own_in(
    command, accounts, third, switched, monkeypatch, data_home
):
    from court_booker.paths import data_folder

    _, guest = accounts
    read = []

    def read_quotas(booker, play_date, moment, report, account_id=None, seen=None, expected=None):
        read.append(account_id)
        data_folder().task_stop.write_text("", encoding="utf-8")  # pressed during the read
        return command.found

    monkeypatch.setattr(quota_command, "read_quotas", read_quotas)
    (data_home / "task.stop").write_text("", encoding="utf-8")  # one left from before

    assert command("--account", guest, "--account", third) == cli.EXIT_ROUND_FAILED

    assert read == [guest]
    failed = [data for kind, data in events(data_home) if kind == "quota_not_read"]
    assert failed == [{"account_id": third, "reason": "Stopped by the user"}]
    assert [login.phone for login in switched] == ["0900000011"]
    assert not (data_home / "task.stop").exists()


def test_the_evening_warns_of_each_machine_s_next_run_with_its_own_settings(
    command, told, book, switched, monkeypatch, tmp_path
):
    monkeypatch.setattr(At, "moment", datetime(2026, 11, 24, 21, 5))
    (tmp_path / "missing.toml").write_text(
        'slots = ["18:00 - 19:00"]\n[[instances]]\nmumu_index = 1\n'
        'slots = ["18:00 - 19:00", "19:00 - 20:00"]\n',
        encoding="utf-8",
    )
    own = book("0900000001", device=0)
    theirs = book("0900000002", device=1)
    customer = book("0900000003")  # books on no machine
    command.found = [Quota("Sân Tennis", "2026-11", 7, "2026-11-27", 0, 0)]

    assert command("--evening", "--account", own, "--account", theirs, "--account", customer) == 0

    # One left: enough for MuMu 0's one slot, too few for MuMu 1's two.
    assert told == [(1, 1)]


def test_the_evening_warns_of_the_sport_the_machine_books(command, told, book, monkeypatch):
    monkeypatch.setattr(At, "moment", datetime(2026, 11, 24, 21, 5))
    own = book("0900000001", device=0)
    command.found = [
        Quota("Sân Pickleball", "2026-11", 8, "2026-11-27", 0, 0),
        Quota("Sân Tennis", "2026-11", 6, "2026-11-27", 0, 0),
    ]

    assert command("--evening", "--account", own) == 0

    assert told == []  # tennis has two left for the two slots


def test_a_job_the_device_failed_is_done_again_once_mumu_is_back(
    command, accounts, third, switched, monkeypatch, data_home
):
    _, guest = accounts
    failures = [guest]

    def read_quotas(booker, play_date, moment, report, account_id=None, seen=None, expected=None):
        command.reads.append((play_date, moment, account_id))
        if account_id in failures:
            failures.remove(account_id)
            raise DeviceConnectionError("adb -s failed: timed out")
        return command.found

    monkeypatch.setattr(quota_command, "read_quotas", read_quotas)

    assert command("--account", guest, "--account", third) == cli.EXIT_OK

    assert [account for _, _, account in command.reads] == [guest, guest, third]
    # Brought up with the guest's login, then brought back with it after the failure.
    assert made[0].logins == ["0900000022", "0900000022"]
    assert [kind for kind, _ in events(data_home) if kind == "quota_not_read"] == []


def test_a_device_that_keeps_failing_is_brought_back_before_each_login(
    command, accounts, third, switched, monkeypatch, data_home
):
    _, guest = accounts

    def read_quotas(booker, play_date, moment, report, account_id=None, seen=None, expected=None):
        command.reads.append((play_date, moment, account_id))
        raise DeviceConnectionError("adb -s failed: timed out")

    monkeypatch.setattr(quota_command, "read_quotas", read_quotas)

    assert command("--account", guest, "--account", third) == cli.EXIT_ROUND_FAILED

    # Each read again once after MuMu is brought back.
    assert [account for _, _, account in command.reads] == [guest, guest, third, third]
    failed = [data["account_id"] for kind, data in events(data_home) if kind == "quota_not_read"]
    assert failed == [guest, third]
    # Each later login, the machine's own last, after MuMu is brought back; no plain switch.
    assert made[0].logins == ["0900000022", "0900000022", "0900000033", "0900000033", "0900000011"]
    assert switched == []


def test_a_task_ends_when_mumu_cannot_be_brought_back(
    command, accounts, third, switched, monkeypatch, data_home
):
    _, guest = accounts

    def read_quotas(booker, play_date, moment, report, account_id=None, seen=None, expected=None):
        raise DeviceConnectionError("adb -s failed: timed out")

    def repair(self, booker, deadline):
        self.repairs = getattr(self, "repairs", 0) + 1
        if self.repairs > 1:
            raise DeviceConnectionError("adb connect failed")

    monkeypatch.setattr(quota_command, "read_quotas", read_quotas)
    monkeypatch.setattr(FakeSupervisor, "prepare", repair)

    assert command("--account", guest, "--account", third) == cli.EXIT_DEVICE

    assert made[0].repairs == 2  # brought up, then a repair that failed; no login after it
    failed = [data["account_id"] for kind, data in events(data_home) if kind == "quota_not_read"]
    assert failed == [guest, third]
    assert switched == []


@pytest.fixture
def shown(monkeypatch):
    """The Windows notifications the command shows, as ``(title, body)``."""
    found = []
    monkeypatch.setattr(
        quota_command, "send_windows", lambda title, body: found.append((title, body))
    )
    return found


def on_machines(data_home):
    """Return the machine each account with a saved login is attached to."""
    from court_booker import credentials
    from court_booker.customers import attached

    return attached(data_home / "booker.db", credentials.default_store())


@pytest.mark.parametrize(("pending", "state"), [(2, "tạm hết, có thể được hoàn"), (0, "hết hẳn")])
def test_an_account_with_the_next_run_s_month_used_up_is_taken_off_its_machine(
    command, told, book, switched, data_home, shown, monkeypatch, pending, state
):
    monkeypatch.setattr(At, "moment", datetime(2026, 11, 24, 21, 5))
    own = book("0900000001", device=0)
    theirs = book("0900000002", device=1)
    command.found = [Quota("Sân Tennis", "2026-11", 8, "2026-11-27", 0, pending)]

    assert command("--evening", "--account", own, "--account", theirs) == 0

    assert on_machines(data_home) == {}  # neither books any more
    assert told == []  # taken off, not warned of
    assert [title for title, _ in shown] == [
        "MuMu 0 · Đã gỡ tài khoản khỏi máy",
        "MuMu 1 · Đã gỡ tài khoản khỏi máy",
    ]
    assert f"Tennis đã dùng hết 8 lượt tháng 11/2026 ({state})" in shown[0][1]
    db = sqlite3.connect(data_home / "booker.db")
    try:
        kept = db.execute(
            "SELECT device, account_id, utility, month, lock, released_at FROM releases"
        ).fetchall()
    finally:
        db.close()
    lock = "used_up" if pending == 0 else "held"
    assert kept == [
        (0, own, "Sân Tennis", "2026-11", lock, "2026-11-24T21:05:00"),
        (1, theirs, "Sân Tennis", "2026-11", lock, "2026-11-24T21:05:00"),
    ]


@pytest.mark.parametrize(
    ("quota", "moment"),
    [
        (Quota("Sân Tennis", "2026-11", 7, "2026-11-27", 0, 0), datetime(2026, 11, 24, 21, 5)),
        (Quota("Sân Pickleball", "2026-11", 8, "2026-11-27", 0, 0), datetime(2026, 11, 24, 21, 5)),
        # On 28/11 the next run books 01/12: November used up does not count.
        (Quota("Sân Tennis", "2026-11", 8, "2026-11-30", 0, 0), datetime(2026, 11, 28, 21, 5)),
    ],
)
def test_an_account_with_the_next_run_s_month_open_stays(
    command, book, switched, data_home, shown, monkeypatch, quota, moment
):
    monkeypatch.setattr(At, "moment", moment)
    own = book("0900000001", device=0)
    command.found = [quota]

    assert command("--evening", "--account", own) == 0

    assert on_machines(data_home) == {own: 0}
    assert shown == []


def test_a_customer_s_account_on_no_machine_is_only_read(command, book, switched, data_home, shown):
    book("0900000001", device=0)
    customer = book("0900000003")
    command.found = [Quota("Sân Tennis", "2026-11", 8, "2026-11-27", 0, 0)]

    assert command("--account", customer) == 0

    assert len(on_machines(data_home)) == 1
    assert shown == []


def test_an_account_not_taken_off_only_logs(
    command, book, switched, data_home, shown, monkeypatch, capsys
):
    def refuse(*args):
        raise sqlite3.OperationalError("locked")

    monkeypatch.setattr(quota_command, "holder_of", refuse)
    own = book("0900000001", device=0)
    command.found = [Quota("Sân Tennis", "2026-11", 8, "2026-11-27", 0, 0)]

    assert command("--account", own) == 0

    assert on_machines(data_home) == {own: 0}
    assert "The locked account was not taken off MuMu 0: locked" in capsys.readouterr().out


def accounts_in(command):
    return [command[i + 1] for i, part in enumerate(command) if part == "--account"]


def test_an_account_not_read_is_read_again_on_the_check_machine(evening, book):
    first = book("0900000001", device=0)
    second = book("0900000002")

    assert evening(fails={second: 1}) == 0

    (one, _), (again, _) = evening.calls
    assert accounts_in(one) == [first, second]
    assert accounts_in(again) == [second] and "--instance" not in again


def test_an_account_the_check_machine_cannot_read_is_read_on_the_second(evening, book):
    book("0900000001", device=0)
    second = book("0900000002")

    assert evening(fails={second: 2}) == 0

    *_, (last, _) = evening.calls
    assert len(evening.calls) == 3
    assert last[last.index("--instance") + 1] == "1"
    assert accounts_in(last) == [second]


def test_an_account_never_read_fails_the_evening(evening, book, capsys):
    book("0900000001", device=0)
    second = book("0900000002")

    assert evening(fails={second: 3}) == 1

    assert len(evening.calls) == 3
    assert f"Quota not read of 1 account(s): {second}" in capsys.readouterr().out


@pytest.mark.parametrize(
    ("moment", "reads"),
    [
        (datetime(2026, 11, 24, 23, 40), True),  # the PC was off at 21:05: caught up
        (datetime(2026, 11, 25, 3, 59), True),
        (datetime(2026, 11, 25, 4, 0), False),  # the run is near
        (datetime(2026, 11, 25, 12, 0), False),  # the next evening reads
    ],
)
def test_the_evening_reads_within_its_hours(evening, book, monkeypatch, moment, reads):
    book("0900000001", device=0)
    monkeypatch.setattr(At, "moment", moment)

    assert evening() == 0

    assert bool(evening.calls) is reads


def test_by_hand_the_evening_reads_whenever(evening, book, monkeypatch):
    book("0900000001", device=0)
    monkeypatch.setattr(At, "moment", datetime(2026, 11, 25, 12, 0))

    assert evening(args=["--any-time"]) == 0

    assert len(evening.calls) == 1


def test_a_pass_ends_before_the_run_wakes(evening, book, monkeypatch):
    book("0900000001", device=0)
    monkeypatch.setattr(At, "moment", datetime(2026, 11, 25, 3, 50))
    monkeypatch.setattr(quota_command, "ACCOUNT_SECONDS", 10_000.0)  # many accounts

    evening()

    ((_, timeout),) = evening.calls
    assert timeout == 85 * 60  # to 05:15
