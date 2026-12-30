# Architecture

Three parts: the **engine** (`engine.py` says how to start it: `python -m court_booker`, or the
packaged app's own exe) books a court in a run of its own; the
**backend** (`court_booker.api`, FastAPI) serves the app's screens; the **UI** (`ui/`, React)
is those screens. The 06:00 task runs the engine alone. How the flow reads the app:
[how-it-works.md](how-it-works.md); facts about the app and MuMu: [field-notes.md](field-notes.md);
the desktop app's design and packaging: [specs/0.5.0-desktop-app.md](specs/0.5.0-desktop-app.md).
Details live in the docstrings; this page says where things are and what must stay true.

## Engine: one run

- `cli.py` parses the arguments (`schedule ...` goes to `schedule.main`), applies them onto
  `Config`, adds the log file, measures the clock, and inside `power.keep_awake()` takes the run
  lock, connects the device and runs the rounds. Errors map to exit codes (`RequestError` 2,
  `DeviceError` 3, `AppNotReadyError` 4, `LockHeldError` 5, Ctrl+C 130; a failed round 1). On
  every path it logs the summary, records the run, sends the
  Windows notification (`notify.py`) and, for a real run, the same words to the user's Zalo
  (`zalo.py`); a failure of either only logs a warning. The report is short on purpose
  (`format_notification`): a mark (✅ all, ⚠️ some, ❌ none, ⏹ stopped), the play day with its
  weekday, the court booked and how many slots, then the slots booked or "nothing booked, see
  Court Booker"; reasons, accounts and the rest are in the app. Discord gets one message for
  the whole run instead, from the first machine's process once every machine is done and
  saved (`send_run_summary`, see `discord.py`).
  After a real run with at
  least one round, `close_emulator` shuts MuMu down.
- Other MuMu instances (`[[instances]]` in the config, each with its own account and its own
  `mumu_index`, `slots`, `subdivision`, `sport`, `court`, `venue_keyword`;
  `config.instance_config`):
  the run's process, once it holds the lock and has cleared stale runs, starts one process per
  entry (`start_instances`: the same command with `--instance N`, without `--slots`,
  `--device`; console output dropped) and waits for them, holding its lock. Each such process
  is a whole run of its own with its instance's settings: its lock `run-mumu<N>.lock`, its log file
  `court-booker-<date>-mumu<N>.log`, its history run, its notification (its court tells it from
  the others'); it never clears stale runs. So an instance that
  fails or freezes holds up no other. Several instances need `mumu_manager` and
  `device = "auto"`; otherwise, or for an entry repeating an instance, the run books with its
  own instance alone (warning). Each run's `run_started` names its instance as `device`.
- `lock.py` + `processes.py`: the run lock `run.lock` in the data folder (pid and process start
  time, so a reused pid is never taken for the holder). A scheduled run takes over a holder
  2 minutes before the start; a stale lock is cleared. The quiet time refuses a dry run or auto
  setup from `wake_at` to start + 5 min. A task on a machine (a cancel, a quota read, an app
  install, a new machine) is refused from 30 minutes earlier (`TASK_AHEAD`, `check_task_time`:
  05:15 for a 05:45 wake): it logs other accounts in on the check machine and may last many
  minutes, and one still going on after a booking machine's run logged its account in would log
  it out a second time, which ends that run.
- `ready.Supervisor` gets the run ready and repairs what fails, until a minute before the
  warm-up (`setup_deadline`: 05:58 for 06:00; at least 2 minutes for a run started late, 5 for
  an untimed one). A run rests on four layers, bottom up: MuMu (`emulator.py`, MuMuManager),
  its ADB connection (`adb.py`), the driver (`driver.py`; uiautomator2 after `DRIVER_STARTS`
  failed starts, `--driver` picks one) and the app on its home screen (`Booker.prepare`). Each
  pass checks every layer and repairs the first that fails: MuMu restarted (shutdown, checked
  stopped, launched, booted in `BOOT_RETRY_WAIT`; the first boot waits `boot_timeout`, and is
  made once the machines before this one in the config have booted, `launch_after` from
  `cli`, `LAUNCH_TURN` each at most and never past half the time to the deadline), the
  serial disconnected alone and connected again (the adb server is shared by the instances'
  processes), the driver started again, the app restarted after growing pauses
  (`APP_BACKOFF`, as a PC just woken may join its network late). `Adb.ping` (`am
  get-current-user`, a call to Android's system server) tells a frozen or hung Android (no
  answer in 10 s) from a lost connection; no answer restarts MuMu at once by ending its
  `MuMuNxDevice` process (`MuMu.kill`, found by its command line), as MuMuManager hangs on
  a frozen instance; another restart shuts it down through MuMuManager and ends the process
  only if it still runs after 20 s. A stalled login (`LoginStalledError`) ends the process
  at once too: a MuMu that froze that way still answered reads of the same screen (field
  notes). Once booted, MuMu is not asked again: the ping tells
  whether it answers. A layer failing `ESCALATE_AFTER` times in a row gets the one below repaired too.
  Failures no repair can change end the run at once (`PERMANENT_ERRORS`: config, MuMu or adb
  missing, the app not installed, a logout without a saved login, a refused login); limits
  stop a failure that keeps coming back (`MUMU_RESTARTS`, `REPAIRS_MAX`). Each repair logs a
  warning and a `repaired` step (`layer`, `action`, `error`); the notification counts them.
  The flow drives a `DeviceHandle`, which a repair points at the new device; a device whose
  call hung is given up without another call. Each MuMuManager command is tried up to 3 times,
  2 s apart, within 20 s each (`emulator.CALL_ATTEMPTS`, `MUMU_TIMEOUT`; the setup checks and
  the backend try once). Every device call runs on one worker thread (`watchdog.py`) and
  fails with `DeviceNotRespondingError` after 60 s; a run that ends on one, or that gave up a
  hung device, exits through `os._exit`, as the stuck thread could hold the exit.
- `runner.run_booking`: `Supervisor.prepare` (above; `prepare()` turns animations and
  notification banners off in one shell command, restarts the app and stops on its home
  screen, `prepare(restart=True)` also without `restart_app`). Then wait on the home screen,
  checked every minute until the deadline (`Supervisor.watch`: `Booker.check_home`, the app
  in front and one screen read, a popup closed; a failure is repaired as above), until
  `start - warm_up_seconds` (the history is held from then, "Events and history"), measure
  the clock again, open the utilities list (`locate_entry`,
  through `Supervisor.run_step`: a failure is repaired and the list opened again, until 15 s
  before the start, `WARM_UP_REPAIRS_END`),
  read it again 2 s before the start, wait until start + 0.1 s, then one round per slot.
  A `BookingError` fails its round only, except: `DeviceNotRespondingError` ends the run after
  its round, and `QuotaFullError` leaves the rounds left unrun ("Skipped: the booking quota is
  used up", no device command). A failure logs the last screen read (`log_last_screen`).
- `runner.save_screen`: a real run that stops on a failure the app did not explain (anything
  but a full slot or court and the app's notices) saves a PNG of the screen in the log
  folder's `screens` (`adb exec-out screencap`, or uiautomator2's `screenshot`; about 1 s),
  logs its path and records a `screen_saved` step: when the app is not made ready, or when
  such a failure ends the last round. One in an earlier round saves none, so the next round
  is not late. A run that books, a dry run and a frozen emulator save none; a screenshot
  that fails only logs. The 30 newest are kept; they hold personal data and stay on the PC.
- `clock.py`: NTP (the configured server, then fallbacks; the answer with the shortest round
  trip) anchored on `time.perf_counter()`, so Windows setting the PC clock during the wait
  changes nothing. Without an answer it is the PC clock, with a warning.

## Engine: the booking flow (`flow.Booker`)

- `screen.Screen` is one `dump_hierarchy` parsed into `Node`s (label, visible bounds,
  clickable); `screen.Match` finds nodes locally. One read per screen state, no element queries.
- The device is used only through `snapshot()`, `tap()`/`tap_point()` (label and point),
  `press_back()`, `_scroll()`, `scroll_page()` (the history page) and `type_text()` (the login only), each counted in `commands`. A full round costs 16 commands
  (tests hold it). A screen that differs from the last read is logged at debug level, so the
  log holds every screen of a run.
- Labels come from `app_language.app_languages(config.labels, config.sport)`: Vietnamese from
  `[labels]`, English built in; the utility tapped is the tile of `sport` (`config.SPORTS`,
  `app_language.ENGLISH_SPORTS`) unless `[labels] utility` names one. `prepare()` finds the
  language on the first screen and uses it; a language without a tile for the sport stops the
  run there.
- Logged out (field notes): `prepare()` also takes the start's notice and the login screen
  (a `password` field) as the first screen. A notice is closed with Back, pressed again only
  while it still shows (Back on the login screen leaves the app); the login screen goes to
  `log_in`, which reads the saved login (`credentials.py`) only then: without one,
  `LoggedOutError` at once. Else it types the phone and the password (`type_text`), taps the
  enabled login button, once more only if nothing changed for 20 s (the app locks an account after
  5 wrong passwords and was seen to take 11 s to answer), and waits for the home screen (`logged_in` step) or a refusal, a notice or a message inside
  a field: `LoginFailedError`. One that says the password is wrong (`AppLanguage.wrong_login`;
  a server error is not, such as the 503 of 2026-12-06) is `LoginRefusedError`, and is kept
  (`refusals.py`, below): that login is not typed in again, by `log_in` or before the logout of
  another account in `check_account`, until it is saved again. The one notice that is no refusal, that the old session
  expired (`AppLanguage.session_expired`, Vietnamese only), is closed with Back and the login
  typed in once more. Neither the home screen nor a message within 40 s is no refusal either:
  `LoginStalledError`, which the supervisor repairs as a frozen MuMu (below), so the login is
  sent again after the restart. All three are `AppNotReadyError` (exit 4). The masked phone is
  logged, never the phone or the password; `Node` keeps no field text.
- `tickets.py`: after a real run that booked, once its result is recorded and notified, reads
  the app's history page (`TicketReader`, through the run's own `Booker`, which `run_booking`
  hands over by `on_booker`) and saves a picture of each ticket just booked in
  `<data folder>\tickets\<code>.png`, cut under the directions link. `cli.read_tickets` starts
  it 3 min after the start of a timed run (06:03) and once no other run is recorded as
  running, 30 s later all the same (a killed run stays recorded so), and limits it to 90 s;
  the lock is held and MuMu stays open meanwhile. Nothing in it changes the run's result or
  exit code. A ticket that does not open costs no other ticket's picture, and what could not be
  read is tried once more. `retention.forget_expired` deletes the pictures of the tickets played
  before the current month (`pictures_since`; a picture file by its own date, taken
  `DAYS_AHEAD` days before its day of play), and what the database holds in words once it is
  older than the 12 whole months before the current one (`kept_since`): the tickets with their
  ledger, the runs with their slots, events and log lines, and the events and log lines of no
  run. It runs at the end of a real run, once every machine's has ended, and when the backend
  starts. The ledger (`ticket_changes`,
  `History.save_tickets`) has a line for each ticket first seen and each status a read saw it
  take, with when: what a month's quota came to and what became of each ticket (played,
  unused, cancelled by hand or for rain the morning after).
  It taps two things only, the history icon (on a list that two reads show alike, as a
  ticket's cancel button is in the same place) and a card by its whole label; pages are
  recognised by their shape, not by captions, so in either language. A picture counts only if
  the directions link is at the same place before and after it.
- `machine_task.py`: a task on one machine's app outside any run, `court-booker cancel` and
  `court-booker quota`, each a task of its own like auto setup: refused from 30 minutes before
  the wake time to the end of the quiet time (`check_task_time`), the machine's run lock held (its trigger the task's name), no run in the history,
  its steps in the activity log (a failure as the task's own error step, with the reason). It
  brings MuMu, the driver and the app up as a run does, checks the account, does its work and
  shuts MuMu again if it started it. A machine switched off in the Setup is driven with the
  first machine's settings (`machine_config`). A task is a list of `Job`s (a quota read's accounts, a
  cancel's tickets), each with the account it needs: with `--account ID` (repeated, 50 at most) it logs each customer's account
  in in turn (`plan`: the machine's own first, then the others in the order named), the
  history's holder being that account, and the machine's own once the work is over, done or
  not (`log_in_own`, `Booker.switch_account`: the app restarted, the account read and
  changed); the app logs the account out on its own machine or phone, whose next run logs it
  in again. A job that fails is reported with its fields (the account's id, the ticket's code)
  and the next one done, unless the device is lost; for several jobs the exit code is then 1.
  A job the device failed (a `DeviceError` while it still connects, such as adb timing out on a
  frozen MuMu) is done again once after `Supervisor.prepare` brings MuMu, ADB, the driver and
  the app back (`Booker.use_login`, 2 repairs a task at most, `MAX_REPAIRS`); the job after it,
  and the machine's own account at the end, come up the same way. A repair that fails ends the
  task, the jobs left reported, without logging the own account in; a machine with none stays
  logged in with the last account.
  Between two jobs the task stops when the data folder holds `task.stop` (the jobs left
  reported `Stopped by the user`), and once 30 minutes before the wake time is reached
  (`task_window`; reported `Stopped before the scheduled run`), the machine's own account
  logged in again as for any end. Refused (exit 2, every job reported) for an account
  without a saved login, and for a machine without one of its own; a failed switch back only
  logs, as the next run reads the account and changes it. The account check of a task names its machine
  in the event, so `History.last_account` counts it: a run near the start never takes the
  other account for the machine's own.
- `cancel.py`: `court-booker cancel <code>... [--instance N] [--account ID]` cancels tickets
  (20 at most) in the app of the machine, each a job (`ticket_cancelled`, or
  `ticket_not_cancelled` with its `code`), with the account the history holds it of logged in
  (`recorded`; `--account` for all; the machine's own for one it holds of none). `cancel_ticket` opens the history page, finds the card among the newest (3 swipes at most),
  opens the ticket, taps its cancel button on the page of that code only, and "Xác nhận" only
  in the dialog that asks the question (labels `cancel_ticket`, `cancel_question`); without the
  question nothing is confirmed. A ticket's page that shows for `_BUTTON_WAIT` (3 s) without
  the cancel button, as the app shows it a few hours before the slot, ends that ticket as too
  late (`TicketTooLateError`, reason `TOO_LATE`), with nothing tapped. The page the app shows after it still holds the old status,
  so the ticket counts as cancelled once a page opened again shows it so, opened every 3 s
  for up to `_SHOWN_WAIT` (90 s), as it may show the cancel late; the tickets read
  then are saved, the ticket opened from them and pictured again (`TicketReader.take_picture`
  into the tickets folder: its page then reads "Đã huỷ"; the picture takes the booked one's
  place, and one that fails only logs), and the quota of the ticket's utility is read again (`moment` `cancel`,
  with the account's id in the event, as no run holds it), once after the last of an
  account's tickets of a utility and month, even when that last one fails.
- `new_machine.py`: `court-booker new-machine` makes another machine's MuMu instance: the room
  checked (`check_room`: 2 GB of RAM an instance besides 4 GB of the RAM installed, not the
  RAM Windows may use, which is less; the copy's disk), the first
  machine's instance shut if it runs (started again after), `MuMuManager clone` asked and the
  copy waited for by its disk size (MuMu answers -502 while it goes on copying; an empty copy
  is deleted), then `MACHINE_SETTINGS` written and read back. A task of the app's
  (`POST /api/machines/new`), under the first machine's run lock.
- `app_install.py`: `court-booker install-app FILE` installs the Vinhomes app from an APK or a
  bundle of them (`.xapk`, `.apks`: a zip of the base and its splits, `unpack`) on every MuMu
  instance on the PC, in turn: started if off and shut after, then `Adb.install_all`
  (`install-multiple -r`, the app's data kept); a newer version there counts as installed. Every
  APK must carry `VINHOMES_CERTIFICATE` in its v2 or v3 signature (`certificates` reads the APK
  Signing Block; the app has no v1): a copy signed otherwise could keep the password a run types
  in. A task of the app's (`POST /api/app/install`), under the first machine's run lock; the
  upload waits in the data folder (`app-upload`) and is deleted once done.
- `quota_command.py`: `court-booker quota [--instance N] [--account ID]...` reads the quota of
  the account on the machine, or of each account it logs in, when asked: the history page once, for the day the next scheduled run books (the next
  `start_at` + 2 days), and a `quota_read` (`moment` `asked`, with the account's id) for the
  machine's own utility and each other one with a ticket that month (`quota.read_quotas`);
  `quota_not_read` when the page was not read far enough. With `--evening` the `moment` is
  `evening`. An account whose month is used up is taken off the machine it is attached to
  (`machines_of`, `release_locked`); fewer left than the machine's slots is not told, as the
  slots past the quota are the user's fallback.
  `court-booker evening`, the evening task's, runs one `quota --evening` on the check machine
  alone, the config's first, with an `--account` for each account to read
  (`evening_accounts`): each booking machine's (`machines`) in their order, a machine with
  none only logged, then each other customer's account with a saved login not known to have
  used the month of the next run up for good (`used_up`: every utility read that month has
  none left and none `pending`; an account unread that month, or read before `pending` was
  recorded, is read). Each pass is given 9 min plus 5 min an account. The accounts not read
  (no `quota_read` since it began, `not_read`) are read again, once more on the check machine,
  then on the second booking machine (`backup_machine`, `--instance`); it ends 1 when one was
  still not read. It reads only within its hours (`evening_hours`): from 21:00, no pass starting
  from 04:00 and each ending by 05:15 (`EVENING_LATEST`, `EVENING_END`), so a start caught up
  after the PC was off never holds MuMu for the run; `--any-time` reads by hand whenever. Without
  accounts it reads the check machine as it is logged in. A machine without an account of its
  own reads and cancels for the customers all the same (`machine_task.plan`) and stays logged
  in with the last one, as it books nothing (`cli.idle_machines`).
- A machine's `days` (config only, `[[instances]]` each its own, `books_on`; no UI) keep the
  daily task from booking for another day of play: `cli.main` returns before the run
  for an instance off that day, and the first machine off that day still starts the others and
  waits for them; `launch_after` leaves out the machines off that day.
- A machine with no account chosen does the same in every real run, the daily task's and one
  started by hand (`cli.idle_machines`, `customers.without_account`): it would book with
  whichever account its app has logged in, and the check machine logs customers' accounts in
  each evening. Only once some account has a saved login (none at all: the config alone books,
  as from the command line), and not when the accounts cannot be read (the run books as
  before). A dry run goes through it all the same, and a run started by hand books whatever
  the `days`.
- `opening.py`: the log of the opening of a timed run, to learn what the app's 06:00 is checked
  against before changing when the first tap comes. Android's clock is read through adb
  (`Adb.device_time`, `date +%s.%N`; the best of 3 reads) during the warm-up and again once the
  rounds are over, never between them; during the first round `OpeningWatch` stands for the
  booker's reporter and only notes when its calendar opened. After the rounds one log line
  ("Opening: ...") and an `opening_measured` event hold the PC clock's and Android's offsets
  from NTP time, the first tap by NTP and by Android's clock, when the calendar opened and the
  attempt that opened it.
- `quota.py`: what the account used of the quota of the utility it books, for a day of play
  (the run's, or the next run's): the tickets of that month of play, and of that day, all but cancelled ones
  (`count`; 8 a month, 2 a day, field notes "Dialogs"). `read_back` swipes the history page
  (`scroll_page`) down to its first card booked before the month could be (the 1st minus 2
  days; `read_since` goes back further at the start of a month, to the bookings of the tickets
  still to play), or to its end (a swipe that brought no card, then one more); neither within
  80 swipes and 150 s (a month may hold some 70 cards, most cancelled), and it tells nothing, as
  cards left unread would show more left than there is. A read tells only when it is whole
  (`checked`): no court's card on the page it could not read (`tickets.unreadable_cards`: a
  card of a sport's tile with a booking code that `parse_card` does not take, as when the app
  changes how it writes one), each ticket known of the account booked within the read seen again
  (`History.known_codes`: tickets stay on the page, cancelled or not), and the cards recorded
  (`History.seen_on` raises once the database failed); else it is a `quota_not_read` and the
  last whole read stands. A status not known here is logged. `cli.read_tickets` reads it after the tickets, and the evening task the accounts at 21:05
  (`quota_command.evening`), the day's cancels in: from 21:00 to 06:00 nothing can be booked,
  so that is what the app checks at the next opening. Nothing is read before the rounds: the
  app's own quota notice stops them (`QuotaFullError`, `RoundResult.quota_full`), and a run
  with such a round reads the tickets and the quota after it as one that booked does, as the
  account then holds more than was known. Each read is a `quota_read` event
  (`moment` after, evening, cancel or asked; the run's `sport`, what is used, what is left, and
  `pending`: the month's tickets counted that may still be cancelled, all but those played and
  read from `SETTLED_FROM`, 18:00, the day after, as rain's cancels come that morning,
  `quota.settled`) and a log line; events of older runs may also hold `moment` before and the slots wanted, from a read
  at 05:46 dropped since. The cards each read swipes past go to the history (`seen`,
  `History.seen_on`): a ticket cancelled in the app by hand, or by the management after rain,
  shows cancelled in the tickets list from the next read on. It only reports: a failure logs.
  A run never puts another account on a machine by itself
  (logging in to another one just before 06:00 could cost the booking, and may log the
  customer's phone out). It only takes one off: when a read (after the tickets, in the evening,
  or asked) finds the account a machine books with has every booking of the machine's sport
  used in the month of its next run's day of play, for now or for good (`quota.lock_of`),
  `quota_command.release_locked` detaches it (that month only: at the month's end the next run
  books in the next one) with why (`CustomerBook.release`: a row of `releases` per machine,
  whose account, the utility, month and lock, and when; gone once the machine is given an
  account or let go of by hand, so the Schedule page says why a machine has none), logs it and
  tells it in a Windows notification
  (`notify.format_account_released`) in place of the warning; the machine then does not book
  (`cli.idle_machines`) until the user chooses another. It is not put back when the month
  opens again.
- `customer_file.py`: the customers as an Excel file (openpyxl, imported by the backend only),
  an account a row; `plan_import` tells what a file read back changes (a customer by name, an
  account by phone number, a 9-digit number given back its 0, each row left out with a code),
  `apply_import` makes it.
- `customers.py` (`CustomerBook`): the customers and the Vinhomes accounts each one gave. The
  database holds names and notes only; an account's login is in the vault under its id.
  Attaching an account to a machine saves its login as that instance's, the one a run reads,
  so a run needs nothing of customers to book (it only notes whose account it is, `holder_on`),
  and an instance's account is the one with its phone number: one account, one machine. Nothing of a machine's login changes while a run holds the
  lock. Logins saved before there were customers get one each when the backend starts (`adopt`).
- `credentials.py`: one `Login` per MuMu instance and per customer account in Windows
  Credential Manager (a data folder set by `COURT_BOOKER_HOME` has names of its own there;
  `advapi32`,
  generic credential `CourtBooker/vinhomes/mumu-N`, kept for this Windows user on this PC,
  whom the daily task runs as); in memory where Windows is missing. `Login`'s repr hides the
  password. The run reads its own instance's (`cli` → `run_booking(login_for=...)`).
  The link to the user's Zalo bot is kept there too (`ZALO`, `CourtBooker/zalo`), and their
  Discord webhook (`DISCORD`, `CourtBooker/discord`).
- `refusals.py`: the saved logins the app refused as a wrong password, in `refused_logins`, by
  the account whose saved login has the refused phone number (a login of no account is not
  kept). The run (`run_booking(refusals=...)`) and the machine tasks give it to `Booker`; a
  password changed in the app is never typed in again until the account's login is saved again
  (`CustomerBook.change_account` with a phone number or password forgets it, so does removing
  the account), so the evening reads cannot reach the app's lock after 5 wrong passwords. The
  user is told once, by a Windows notification when those are on (`format_login_refused`), and
  the Customers and Quota pages show "Wrong password" (`login_refused_at`). A database that
  cannot be read tells of no refusal.
- `zalo.py`: the user's own Zalo Bot (bot.zapps.me, free; the token from the "Zalo Bot Creator"
  mini app). Zalo lets a bot write only to someone who wrote to it, so linking reads who wrote
  to the bot last (`getUpdates`, waiting up to 10 s), writes back, and only then keeps the token
  and that chat together in the vault (`Link`; the token never in a log, the config or an
  answer, and no address of the Bot API is logged, as each holds it). After a real run each
  process sends its outcome (`send_report`), and after the tickets the picture of each one it
  booked with a caption (`send_tickets`: court, day and slot; the picture shows the rest); a failure
  skips that message only. `zalo_notification` switches it off; tests never reach the network
  (`tests/conftest.py`).
- `discord.py`: the run's one message, through a webhook of a channel on the user's own
  Discord server (free, no identity check). A webhook posts whenever asked, so linking only checks the address
  (`GET` the webhook, for its name), posts the test message and keeps the address in the vault
  (`Link`; it holds the webhook's secret, so it is never logged, written to the config or
  answered). Posts mention nobody, wait for Discord's answer (`?wait=true`), send a User-Agent
  of their own (Discord turns away urllib's) and, when Discord answers 429, retry once after
  the wait it gives (up to 10 s). The other machines' processes send nothing there: the first
  machine's process, which starts and waits for them, reads the whole run back from the
  history once all are done and its tickets saved (`cli.run_summary`:
  `history_read.runs_since`, the newest real run of each machine since the run began, its
  slots, account and tickets) and posts one message (`notify.format_summary`,
  `send_summary`): a headline, all a phone's notification shows, with the play day and its
  year to find it by search ("**Lịch sân T6, 12/12/2026** · Thành công **4/5** ca"), then a
  card coloured by the outcome (green all, yellow some, red none) with a block per machine,
  led by what a phone shows first ("**S6 · customer** · Máy N · account"), then a line per
  slot, earliest first: its time and the ticket's code as inline code (a tap copies them), or
  the few words of why not, as the app says them; and the tickets' pictures attached (10 at
  most). A message refused with its pictures goes once more without them.
  `discord_notification` switches it off.
- `prepare()` makes sure of the account (`check_account`) when a login is saved for the machine:
  it opens the account tab, reads the phone number, and logs out and in with the saved login
  if it is another one, once a run; then the number must be right (`WrongAccountError`, not
  repaired). A number that cannot be read is tried again after a restart, then the run goes
  on only if an earlier run saw this account on this machine (`History.last_account`, from
  `account_checked` events, which hold the masked number). A run begun less than 2 minutes
  before its start skips the check then (`Booker.hurry`). Labels, never places, are tapped:
  the button above "Đăng xuất" deletes the account. No log holds a whole number.
- `prepare()` then tells the account's subdivision (`read_account`) from the apartment code
  on the home screen it read anyway ("BS…" → `bs`, "S…" → `origami`; 0 commands). Only the
  subdivision is logged and reported (`account_subdivision`), never the code (personal data).
  A court the catalog lists in another subdivision is a warning in the log and the Windows
  notification (`cli.AccountSink`), not an error: the guess may be wrong. Any failure there
  only logs.
- Every transition is `tap_and_advance(screen, target, name, find_next)`: tap, then read until
  `find_next` finds the next screen, up to `timeout` (30 s). The tap is repeated every 2 s
  while `target` still shows (a swallowed tap), never while the app loads (target gone).
  Closed loop everywhere: act on what the read shows, never on a fixed delay alone.
- Round: `open_slot` (utility → calendar; a notice in its place, such as the closed-hours one,
  is closed and the utility tapped again until `open_retry_seconds`, 15 s, whose old default
  of 60 s, written into every saved config until 1.2.0, reads as 15; a date or slot not listed
  yet reloads the calendar) → `select_date` (the day tapped once clickable, again every
  0.5 s while the calendar's prompt stays) → `select_slot` (tapped once "Tiếp tục" shows
  enabled) → "Tiếp tục" → `_after_calendar` (court list, the venue page, the booking details
  page of a utility with a single court, or a notice, which fails the round at once) →
  `select_court` (or `check_single_court` when a page with one choice passed on to the
  details page by itself: it must name the configured court)
  → "Tiếp tục" → confirmation page → `accept_and_confirm`.
- Venue page (`_venue_entry`): a single venue is tapped whatever its name; of several, the one
  `catalog.py` lists the court under (its name before the line break), else the one naming
  `venue_keyword` (a court typed by hand). A full venue ("Hết chỗ") fails the round at once.
- `catalog.py`: the subdivisions (`origami`, `bs`), their sports in the app's order, venues and
  courts (app name; block, kind and number for the UI's label, the kind one of
  `COURT_KINDS`), from the field notes. The run needs no subdivision: the
  court names its venue. The `subdivision` setting (empty: the account's) only checks the
  settings (`validate_config`: a known subdivision that has the sport).
- A court cut off by the bottom edge is tapped without a swipe: it is in the tree, and the
  driver clicks it by its label (seven basketball courts).
- `select_court`: the court list can move under the tap (field notes), so the booking details
  page must name the configured court; another court is left with Back and tapped again.
- `accept_and_confirm`: tick, then "Xác nhận" at least 0.2 s later. Booked only once the
  ticket's title shows; a notice fails the round (`BookingRejectedError`, `QuotaFullError` when
  it holds the `quota_full` label). "Xác nhận" is tapped again every 3 s while the page still
  shows it enabled; a notice after such a second tap, or nothing within `timeout`, is
  "Outcome unknown" (`BookingUnconfirmedError`). A dry run stops before "Xác nhận".
- Navigation back (`return_to_utilities`, `return_to_home`, `go_back`) presses the next Back as
  soon as the screen before shows; Back is never pressed on the home screen (it leaves the app).
  A promotion popup over the home screen (`dont_show_again` label) does not close with Back:
  both close it with its unlabelled X (`close_popup`) and wait for the home screen. The notice
  of bills due is closed the same way with its "Bỏ qua" (`AppLanguage.skip`).
  `prepare()` also tells the language by the popup's label, and watches the home screen 2 s
  for it (`_POPUP_WAIT`), so it is closed before a round taps "Tiện ích".
- Google Play's update screen, which the app opens when its version may no longer be used
  (`Dismiss update dialog` or `Google Play` in the dump, at the start or over the home screen):
  `prepare()` updates the app (`update_app`): taps the unlabelled "Update" (none while the
  download already goes on), reads the installed version (`dumpsys package`, `app_version`)
  every 5 s until it changes, opens the app's page in Google Play once after 45 s (a download
  left "Pending..."), reports `app_updated` and raises `AppNotReadyError`, so `ready.py`
  starts the updated app again; not updated within 10 min, the try fails as well. So the
  evening reads and the getting ready from 05:45 update it, well before 06:00.
- `book()` returns `Booked`: date, slot and court read on the confirmation page (a difference is
  a warning only) and the ticket's status, from reads the round makes anyway.
- Pure modules (testable without a device): `geometry.py`, `screen.py`, `app_language.py`,
  `catalog.py`,
  most of `clock.py`.

## Events and history

- `events.py`: progress events beside the log lines. `EventKind` values are stable strings
  (database values, UI message keys). `Reporter` swallows sink errors: reporting never costs a
  booking. The CLI emits `run_started`, `device_ready`, `run_finished`; `run_booking` the run's
  steps and `slot_booked`/`slot_failed`; `Booker` the steps of a round.
- `history.py`: `booker.db` (SQLite, WAL, migrations by `PRAGMA user_version`) as an event sink:
  `runs` (with the MuMu instance as `device`, from schema 2; empty for older runs; `court` is
  the configured court until a slot is booked, then the court the app booked; whose account it
  books with, from schema 6), `run_slots`,
  `events`, the tickets with whose account they are of, and the run's log lines (about 0.13 ms per
  row written). Whose it is (`Holder`: the account's id, and the customer's and account's names)
  is the chosen account's, noted once the run holds its lock (`cli.note_holder`), as a run books
  with that account or not at all; empty on a machine without a chosen one. It never costs a
  booking. Reading it back gives the names of today, those of then once the customer is removed.
  A timed run holds its writes in memory from the warm-up to the end of the rounds
  (`run_booking`'s `on_race`, `History.hold`) and writes them in one transaction after
  (`release`, also on `close`): machines booking at once never wait for each other's writes.
  Outside that, a write waits up to 5 s for another writer (`BUSY_TIMEOUT`). The first
  database error turns history off for the process.
  Schema changes only add columns, so an older runner still writes to a newer database.
- `retention.py`: how long the data folder keeps what it records, the words the 12 whole
  months before the current one (`KEPT_MONTHS`) and the tickets' pictures their month
  (`forget_expired`, described with the tickets above).
- `history_read.py`: read-only queries for the backend (runs, one run, events, the live feed's
  `events_after`, `account_subdivisions`: the subdivision each
  MuMu instance last told); it migrates an older database first.

## Configuration and data folder

- `config.py`: `load_config` refuses unknown keys but never validates, so an existing config
  never stops the 06:00 run. `validate_config` runs before every save. `save_config` writes
  atomically, without comments, with only the labels that differ from the defaults and the keys
  of `_WRITTEN_WHEN_CHANGED` (and an instance's `sport`) only when changed: an older runner
  refuses keys it does not know.
  New fields go into the dataclass and `config.example.toml`.
- `paths.data_folder()`: `%LOCALAPPDATA%\CourtBooker` (`COURT_BOOKER_HOME` overrides) with
  `booker.db`, `run.lock`, `logs/`, the app's `config.toml`, `power-plan.json` (the PC's own
  power values while it is kept on) and `apps-seen.json` (whether the setup checks last saw the
  Vinhomes app on each MuMu instance). The CLI's config comes from
  `--config`; a relative `log_dir` resolves beside it.
- `device_setup.py`: checks (MuMu installed, MuMu screen settings, MuMu cores and RAM, wake
  timers, app installed)
  and `auto_setup` for the fixable ones (`court-booker setup [--auto]`). `GET /api/setup`
  only checks, each instance apart (`check_machine`): the app is read while the instance runs
  and remembered in `apps-seen.json`, which the app install also writes, so an instance that
  is off tells its app as last seen. The screen, the cores and RAM, and the app are checked on every instance (`[[instances]]` too) as one
  item: the worst status, each instance's detail ("MuMu 1: …"); auto setup sets each wrong
  screen, and gives each instance 2 cores and 2 GB, exactly (`CPU_CORES`, `MEMORY_GB`, read
  as `vm_cpu` and `vm_mem`). Without a button: `ready.Supervisor` finds MuMuManager.exe when the configured
  path is wrong (`find_manager`, the config is not rewritten) and calls `prepare_screen`
  and `prepare_performance` before starting each instance (a stopped MuMu gets 540x1600 at 220
  DPI and 2 cores and 2 GB exactly; a running one is only logged, never restarted before the
  start); `schedule install` and
  `PUT /api/schedule` call `ensure_wake_timers` (`powercfg`).
- `schedule.py`: the Windows task (`schtasks`) that wakes the PC at `wake_at` and runs the
  engine of whatever installed it: the runner folder's Python, or the packaged app. A start
  missed (the PC did not wake) runs as soon as it can (`StartWhenAvailable`): before the start
  time it still books, after it the run ends at once. With it, installed and removed together,
  `court-booker-evening` wakes the PC at 21:05 (`EVENING_AT`) and runs `court-booker evening`;
  a start it missed runs once the PC is on (`StartWhenAvailable`, up to 9 h), and the evening
  itself reads only within its hours (`quota_command.evening_hours`). The installed app's backend installs the
  task again when it starts (`server.refresh_daily_task`: only while it is on, never from the
  sources, around the scheduled run or while a run goes on), so an update's task settings apply.
- `time_sync.py`: the Windows clock set to NTP time before each wake, since Android takes the
  PC clock only when MuMu starts and the app opens by Android's clock (field notes). Switched on,
  `court-booker time-sync install` runs elevated (`ShellExecuteExW` "runas", so Windows asks;
  No is `TimeSyncDeclinedError`): Windows Time takes `time.google.com` and starts with Windows,
  and a SYSTEM task `court-booker-timesync` runs `w32tm /resync /force` a minute and half a
  minute before `wake_at`, waking the PC. A standard user cannot read that task, so the times set
  are kept in the data folder (`time-sync.json`). Off removes the task (elevated too); Windows
  keeps its time server. A change of `wake_at` leaves the task where it was.
- `keep_on.py`: the PC kept on while plugged in, in the active power plan's plugged-in values
  (`powercfg /qh`, which shows the hidden ones too; a setting the PC lacks is left out): no
  sleep, no hibernation, nothing on closing the lid, Wi-Fi power saving and USB selective
  suspend off, and wake timers allowed. The screen timeout is the user's (`settings`): a dark
  screen stops nothing, but with Modern Standby (`GetPwrCapabilities`' `AoAc`), where a dark
  screen is standby, so there the screen never turns off. The values found first are saved in
  the data folder (`power-plan.json`) and given back when switched off, else the Balanced
  plan's; the values on battery stay. It is on only while every value it sets is the one
  wanted, so such a value changed by hand shows it off.

## Desktop window (`desktop/`)

A Tauri shell around the backend, built by the `Desktop` workflow; the PyInstaller folder
(`packaging/court-booker.spec`, `tools/build_app.py`) is one of its resources. It shows a waiting
page, starts `court-booker.exe serve` without a window, waits for `/api/health` and moves on to the
backend's page. A backend that already answers is used as it is, and only a backend started here
is stopped on leaving. The backend starts from a plain path, without Tauri's `\\?\` prefix, as it
writes its own path into the daily task. It must stay true that nothing about a booking runs in the
window: the daily task runs `court-booker.exe` alone, with the window closed.

The update button: the page reaches two Rust commands, `update_version` and `install_update`,
through the `updates` capability, the only one for the remote page `http://127.0.0.1:8765/*`
(`build.rs` names the commands, so nothing else is reachable). The updater reads `latest.json`
from the newest release page and installs only what the updater key signed. `install_update`
refuses while a run holds the lock (`GET /api/status`), and stops the backend it started before
the installer runs, since both use the files the installer replaces. In `ui/`, `desktop.ts`
calls the commands; `UpdateButton` shows only in the window, when a newer version is out, and
is locked while a run holds the lock and in the quiet time.

Before copying a file, the installer (`windows/hooks.nsh`, `NSIS_HOOK_PREINSTALL`) stops every
process of the install folder, whoever started it: the window, the backend, a dry run. Windows
refuses to overwrite a running program, and a backend the window had not started left an update
half done on 2026-11-18. A real booking (an engine process without `serve`, `setup`,
`schedule` or `--dry-run`: the 06:00 run, a run by hand) is never stopped: the installer then
ends at once with exit code 2 and a message, before changing anything.

The uninstaller removes the daily task when its command is in the install folder
(`windows/hooks.nsh`), not on an update, which runs no uninstaller. `tools/check_installer.ps1`
proves install, serve, an update over a running backend, an update refused during a booking and
uninstall on the `Desktop` workflow's clean runner.

## Backend (`court_booker.api`)

`create_app(AppContext)`; `court-booker serve` listens on 127.0.0.1:8765, docs at `/api/docs`.
With a built UI in `court_booker/ui` beside the code, as in the packaged app, it serves that too
(`api/ui.py`), so the window has one origin and needs no CORS: `/api` and the live feed win, and
any other address that is no file answers `index.html`. In development the folder is absent and
Vite serves the UI.
It has no login, so `api/local_only.py` refuses (403 `forbidden`, a WebSocket closed with 1008)
every request whose `Host` is not 127.0.0.1 or localhost (a name pointed at this PC by a site)
or whose `Origin`, when sent, is not a page of this PC on any port (the window, Vite): a page
of another site open in a browser cannot start a dry run or read or change the settings.
`cli.serve` imports it lazily, so a run never loads FastAPI. Route modules skip
`from __future__ import annotations` and use `Optional` (Python 3.9 evaluates them).
`CourtBookerError`s become `Problem` JSON with an `error` code (409 `lock_held`, 400
`bad_request`, 503 `device`/`app_not_ready`/`notification`/`schedule`, 500 `engine`); invalid
values 422 `invalid_request`.

| Route | Does |
|---|---|
| `GET /api/health` | Version; no device access |
| `GET /api/status` | The Overview in one call: running run (with `runs`: the lock holder's run, then those of the instances it started), schedule, last run, `wake_blocked` (the schedule on but wake timers off: `powercfg`, asked only with no run going on), `released` (each machine a quota read left without an account, whose it was and why, `history_read.releases`); never calls MuMu |
| `GET /api/runs`, `/api/runs/{id}`, `/api/runs/months` | Runs newest first (filters, by the month played or the month started, paging by id) with whose account each booked with, one run with steps and log lines, months of real bookings |
| `GET /api/events` | Activity steps newest first |
| `GET`/`PUT /api/settings` | Booking settings without the hidden keys (`HIDDEN`: the notification), with each `[[instances]]` entry in full; `PUT` validates, refuses added or removed instances, saves only on a change |
| `GET /api/mumu-instances` | The MuMu instances MuMuManager knows, lowest first (`emulator.instance_indexes`); empty when it is not found or fails |
| `PUT /api/instances/{mumu_index}` | A machine beside the first on or off: adds its `[[instances]]` table (taking every setting from the top) or removes it; no `enabled` key, which an older runner would refuse |
| `GET`/`PUT /api/notifications`, `POST .../test` | The Windows notification's switch and language; a sample notification |
| `GET`/`PUT`/`DELETE /api/zalo`, `POST .../link`, `POST .../test` | Whether runs send to Zalo and the name of the chat (never the token), the switch, forgetting the link; linking a bot's token to whoever wrote to it last (400 `zalo_token`, 409 `zalo_no_message`, 503 `zalo`), a sample message (409 `zalo_unlinked`) |
| `GET`/`PUT`/`DELETE /api/discord`, `POST .../link`, `POST .../test` | Whether runs post to Discord and the webhook's name (never its address), the switch, forgetting the link; linking a webhook's address after a test post through it (400 `discord_url` for no webhook or one Discord does not know, 503 `discord`), a sample message (409 `discord_unlinked`) |
| `GET`/`PUT /api/time-sync` | Whether the clock is set to NTP time before each wake and when (`time_sync.py`); `PUT` switches it once Windows' question is answered, 409 `time_sync_declined` when it was not, 503 `time_sync` when setting up failed |
| `GET`/`PUT /api/keep-on` | Whether the PC is kept on while plugged in (`keep_on.py`), and whether it has Modern Standby; `PUT` switches it, 503 `power` when `powercfg` fails |
| `GET /api/setup` | What the PC has: MuMu Player, wake timers, and each MuMu instance's screen, cores and RAM, and app; nothing is changed (auto setup is the command line's). 409 `lock_held` around the scheduled run and while a run or a task uses MuMu |
| `GET`/`PUT /api/schedule` | The task: state and times; switching on needs none and allows wake timers. Never switch it on from a development backend: the task would run the development Python |
| `POST /api/runs/dry-run` | Starts a dry run in its own process (refused in the quiet time, before the start time and from 21:00 when the app is closed, or while a run holds the lock) |
| `POST /api/runs/now` | Books for real in its own process, as by hand (`manual`): with `--at` the start time before it, at once from it; refused before the wake time and from 21:00 (`lock.check_booking_hours`), and as a dry run while something runs |
| `GET /api/tickets`, `/api/tickets/{code}/photo` | Every machine's tickets as the runs and quota reads last read them (`history_read.list_tickets`; `month=YYYY-MM` keeps those played in that month, as the UI asks), with whose account each is of (`account_id` as the customers list it) and the machine that cancels it (`machine`: the check machine, the config's first, for a ticket of a known account; the one that read it when no chosen account did, as only that app has it logged in), and a ticket's picture from the data folder's `tickets`, by its code alone |
| `PUT /api/tickets/{code}/sent` | Mark the ticket sent to its customer now (`sent_at`, schema 7), or not; a later run reading it again keeps the mark |
| `GET /api/tickets/photos` | The pictures of the tickets `code` (repeated) in one zip, stored, each named as the UI saves one (`photo_name`); those without a picture left out, 404 when none has one |
| `POST /api/tickets/{code}/cancel`, `POST /api/tickets/cancel`, `GET /api/tickets/cancel`, `POST /api/tickets/cancel/stop` | Start `court-booker cancel` for one ticket, or for `codes` (1 to 20), on their `machine` (`start_cancels`: the engine finds each ticket's account in the history; refused for a ticket cancelled already, 409 `ticket_cancelled`, of a removed account, 404 `not_found`, for tickets of different machines, 409 `many_machines`, and as a quota read below is); how the one started last goes (`code` for one ticket's, `account_id`, each ticket an item in the order the task goes, the machine's own account's first, from the `ticket_cancelled` and `ticket_not_cancelled` events, `running`, its `exit_code`); and ask it to stop after the ticket it cancels (`task.stop`, `ask_stop`) |
| `POST /api/machines/{mumu_index}/open` | Launch the machine's MuMu, or show its window if it runs (`MuMu.show_window`); refused in the quiet time alone (it cannot last into the run) and while a run, a dry run or a task goes on (409 `lock_held`), 503 `device` without MuMuManager |
| `POST /api/app/install`, `GET /api/app/install` | Start `court-booker install-app` with the file sent as it is (`application/octet-stream`, 400 for an empty one or one past 1 GB), and how the one started last goes (2: not the app's own file); a task as below |
| `GET /api/machines/room` | Whether one more MuMu instance would fit (`check_room`), and why not (`ram`, `disk`); room is assumed where MuMu cannot be asked |
| `POST /api/machines/new`, `GET /api/machines/new` | Start `court-booker new-machine` (409 `no_room` without the RAM or disk, 503 `device` without MuMuManager), and how the one started last goes; a task as below |
| `POST /api/machines/quota`, `GET /api/machines/quota`, `POST /api/machines/quota/stop` | Start `court-booker quota` with an `--account` for each of `account_ids` (1 to 50) on the check machine, the config's first, whichever machine each is on or none, its own first (refused for an account without a saved login, 409 `no_login`; a check machine without an account of its own stays logged in with the last one); how the one started last goes, each account an item (`waiting`, `running`, `done`, `failed` with its reason) from the `quota_read` and `quota_not_read` events since it started (`history_read.task_outcomes`); and ask it to stop after the account it reads (`task.stop`). Both are tasks (`api/tasks.py`): each in its own process like the dry run, one at a time, refused from 30 minutes before the wake time to the end of the quiet time (`check_task_time`) and while a run, a dry run or another task goes on (409 `lock_held`); `/api/status` shows one running (its kind as the trigger), and no dry run starts meanwhile |
| `GET`, `POST /api/customers`, `PUT`, `DELETE /api/customers/{id}` | The customers with their accounts (phone numbers whole, never a password; logs and events still mask them), each with the last quota read of every utility and month from this one on (`quota`, from the `quota_read` events of the runs that knew the account, `history_read.quota_readings`; the app shows the month of the next booking), when its history page was last read whole (`read_at`) and a read that failed after it (`not_read_at`, `not_read_reason`, from `quota_not_read`; `history_read.account_reads`); one with an attached account is not removed (409 `account_attached`) unless `detach` is asked for |
| `POST /api/customers/{id}/accounts`, `PUT`, `DELETE /api/customer-accounts/{id}` | A customer's accounts; one phone number, one account (409 `phone_taken`); a new phone number or password is its machine's too, refused while a run goes on (409 `lock_held`) |
| `GET /api/customer-accounts/{id}/login` | The saved phone number and password, whole, for the account's form; `no-store`, and only this PC reaches it (`local_only.py`). With the file below, the only routes that answer a password |
| `GET /api/customers/file`, `GET /api/customers/file/template`, `POST /api/customers/file` | The customers as an .xlsx file (`customer_file.py`), the passwords with `passwords` (`no-store`); the columns alone; a file read back: what it changes (`apply` makes it), 400 for a file that is not a workbook of the columns, 409 `lock_held` to apply while a run goes on |
| `PUT`, `DELETE /api/machines/{mumu_index}/account` | Attach an account to a machine (it moves from another one), or none; refused while a run goes on (409 `lock_held`), and for an account whose last read has every booking of the machine's sport used in the month of the next run's day of play, for now or for good (409 `account_locked`, `quota.sport_lock`) |
| `GET /api/accounts` | The subdivision each MuMu instance's account told last (`history_read.account_subdivisions`); one the catalog no longer lists is left out |
| `WS /api/live` | Pushes each new step |

After a route, model or catalog change: `python tools/export_openapi.py` (writes
`ui/openapi.json` and `ui/src/catalog.json`), then `npm run api:types`
(`tests/api/test_api_schema.py`, `tests/test_catalog.py` and CI fail until they match).

## UI (`ui/`)

- Vite, React 19, strict TypeScript, ESLint (type-aware), Prettier, Vitest + Testing Library
  (jsdom). Version holds that need Node 22.22 (jsdom 30, React Router 8) are skipped by Dependabot.
- `src/paths.ts` names every page and the old addresses that lead to them, keeping
  `?run=`; `routes.tsx` maps them to `pages/`. `i18n/` (Vietnamese
  default, English; same keys, checked by a test). `styles/` holds the tokens in three tiers, tiers 1 and 2 as
  Tailwind CSS's theme (`index.css` loads Tailwind's theme and utilities, without its preflight,
  then the tokens, Inter and `base.css`; rules in [design.md](design.md); tiers and contrast
  checked by `tokens.test.ts`); the shell and the components use Tailwind classes, the pages
  not yet moved CSS Modules on the same tokens. Every icon is one of Lucide's, named in
  `components/Icon.tsx`. The controls (`Button`, `IconButton`, `Menu`, `Tabs`,
  `SegmentedControl`, `FilterSelect`, `Checkbox`, `Switch`, `Dialog`) are built on React Aria
  Components, and with `StatusBadge`, `Stamp`, `Alert`, `EmptyState` and `PageHeader` make the
  set [design.md](design.md#components) says when to use; the label over a value or a section is
  the `Overline`'s (`OVERLINE` for a module-free label); the look of a button, also for a link,
  is `buttonVariants`; pages draw none of their own. Each has stories
  for Storybook (`.storybook/`, `npm run storybook`; CI builds it) and tests that run axe on it
  (`test/axe.ts`, the WCAG 2.2 A and AA rules but contrast, which `tokens.test.ts` checks).
- `src/mocks/`: a made-up backend (MSW): `data.ts` builds three machines, four customers, three
  weeks of runs with their steps, tickets and quota reads, dated from the moment it runs;
  `handlers.ts` answers every route from it (changes kept in memory, nothing started), and
  `/api/health` answers `"mock"`. Only `vite --mode mock` (`npm run dev:mock`) starts it
  (`main.tsx`) and serves its worker (`mocks-public/`); the release leaves it out.
- `e2e/` (Playwright, `npm run e2e`, CI's `e2e` job): every page opens on the made-up backend,
  shows its data and passes axe; a test fails if the page's backend is not the made-up one.
- `src/api/`: types generated from `openapi.json` (`schema.d.ts`), a typed client, React Query
  hooks (`queries.ts`, `mutations.ts`) and the live feed (`live.ts`, one WebSocket, reconnects
  with `?after=`). Data is refreshed only at run boundaries (`staleKeysFor`): a run's own steps
  send no request, so the UI never slows a booking.
- `steps.ts` words each event kind (a new kind fails the type check); `reasons.ts` turns the
  engine's English reasons into a few words (`notify.REASONS` holds the same words; a test
  compares them).
- Seven pages by task, named in the side bar in the order of a day (`components/Sidebar.tsx`,
  `paths.ts`; the addresses of the pages there were before redirect, keeping the query,
  `OLD_PATHS`): Tổng quan `/`, Lịch đặt `/schedule`, Vé `/tickets`, Khách `/customers`, Hạn mức
  `/quota`, Lịch sử (`/history`, `/history/stats`) and Cài đặt (`/settings`, its steps at
  `/settings/setup`). The pages of a list beside its detail fill the window, each part
  scrolling on its own (`App.tsx`); the others scroll as a whole. Every page works from 1024 px
  wide (`--app-min-width`) and is at most 1360 wide beside the side bar, which keeps only its
  icons below 1280 (the words stay the links' names). The side bar opens with the logo
  (`components/Logo.tsx`: "courtbooker", its "o" a clock at 06:00; below 1280 the clock alone on
  a blue tile, as on the app's icon) and the version installed, counts on "Tổng quan" what
  stops the next 06:00 run and shows at its foot the run going on (`RunningStatus`) and the
  update button; the language is in the Settings.
- `taskTime.ts` (`useTaskLock`) says, from 30 minutes before the wake time to the start + 5
  minutes (`quiet.ts` `inTaskTime`, as `check_task_time`), why no cancel, quota read, app install
  or new machine starts: their buttons are disabled with those words beside them or on hover.
- `blockers.ts` (`useBlockers`) lists what stops the next 06:00 run or costs it a slot, each with
  the page that sets it right (`Blocker.to`): the daily switch off, Windows keeping the PC from
  waking, what the setup lacks for a machine that books (`setupProblem`: MuMu Player, its MuMu
  instance, the Vinhomes app; the setup checks read when the app opens and every 15 minutes,
  `useSetupSteps(true)`, never on focus, as they ask MuMu), and from `readiness.ts` a machine
  that books without an account (while a customer has one to choose; why, when a quota read
  took it off: `released` of `GET /api/status`), or whose account's last read failed or was
  read whole more than 26 hours ago (`staleReads`: the evening reads every account each day, so
  what is left may be old). The danger ones stop a booking, the warnings cost a slot. Two
  machines on one court and slot, and more slots than an account has left, are not told: the
  user arranges them, one falling back on the other.
- `pages/OverviewPage.tsx`, its parts in `pages/overview/` (`model.ts` reads what they show
  once: `useMorning`, `useNextRun`; `machineFacts.ts` gives the settings, the customers and the
  newest scheduled run of each MuMu instance, `useRuns` limited to 60), only to look at: what
  is changed is changed on its own page. Two tables alike (`MachineTable.tsx`, a row group per
  machine, `components/table.ts`: a mark before the machine's name, its account, court and
  slots, the day of play), each with one button: `Morning.tsx`, "Lượt trước", the newest 06:00
  run (none before the first; the mark from the slots booked of those tried, `countTone`), each
  slot booked or not, why one failed on hover (`failureReason`, the run's error when it failed
  before any slot), the machine's name linking to its run, a button to the Tickets;
  `NextRun.tsx`, "Lượt tới", the machines switched on, the mark their state (ready, to check,
  not ready, or not booking for one whose days leave out the day of play, its slots and day
  struck through), the blockers' words on hover only, the name linking to the machine on the
  Schedule page, the blockers of the whole PC above as one line each leading to the page that
  sets them right, a button to the Schedule page. While a booking or a dry
  run goes on, `LiveTicket` shows it on top: one ticket per run of `running.runs`, named "MuMu
  N" when several instances book side by side. A new PC with setup steps left and no run yet is
  led to the steps first.
- `pages/SchedulePage.tsx`: every machine as a card (`schedule/MachineCards.tsx`, "Máy 1",
  "Máy 2", "Máy 3": one per MuMu instance, by its index, always three at least: those the
  `[[instances]]` lack are the lowest MuMu instances free, switched off, so each keeps its name
  whichever of the others is on; each card holds a button that names it with its state as a mark
  before the name (`TONE_ICONS`), what stops it on hover of the mark and as the button's
  description; while its instance is there, a button that opens it,
  `POST /api/machines/{mumu_index}/open`; on any but the first, which always books, its switch,
  `PUT /api/instances/{mumu_index}` (switched on while its MuMu instance is not on the PC, it
  leads to `/settings/setup?step=mumu` instead); both locked while a run goes on; and under
  them, for a machine that books, `AccountPicker`), the ticket of the one pressed
  (`?machine=N`) beside them (`BookingTicket`: on top what is set, the play day and court side by side and the
  slots on a row of their own; under a rule its subdivision, sport, court and up to
  two slots, saved on each press) or `LiveTicket` while a booking goes on. Under the cards,
  "Chạy ngay": the dry run (`DryRun`, its last one as its day, time and a
  `components/Mark.tsx`, why it did not pass on hover) and
  the booking now (`BookNow`: after a question, from the wake time to 21:00 by `useNow`'s
  clock), which use every machine switched on. `AccountPicker` shows the account in use (its
  name, then its phone number) with what it has left of the sport the machine books in the
  month of the next booking ("còn 1/8", from its last quota read); a press opens a dialog named for the machine ("Chọn tài khoản
  cho Máy 1"): the customers with accounts on the left, under a search by name or phone number
  (`customerSearch.ts`), the chosen one's accounts on the right (its label under the phone
  number), each with no count but a mark (`quota.ts` `markOf`): an amber warning at `FEW_LEFT`
  (one) left, a red lock with every booking used, for now or for good alike (`lockOf`, as
  `quota.lock_of`), which is not to be chosen (the one in use stays pressed); what is left, why
  it is marked ("Tạm hết" or "Hết hẳn", `markWhy`) and when it was read are the line's tooltip
  and what a screen reader says, and a machine icon with the number of the machine that uses it,
  if another. The account in use shows its count, with the warning, or the lock alone; nothing
  while the month is not read. A press saves one and closes, one that another machine books
  with moves only after a question, and "Không chọn tài khoản" books with the one logged in. `components/QuotaLine.tsx` shows what is left of
  each utility's quota in the month the next booking is for (`quota.ts`, from the schedule's
  `next_play_date`), as the last run read it ("Tennis còn 1/8"), none left marked, when it was
  read in the tooltip. `machines.ts` lists the machines from the settings and from the MuMu
  instances on the PC (`GET /api/mumu-instances`, read once). `booking.ts` holds the slots and
  the two-slot limit, and reads the subdivisions, sports and courts from `catalog.json`,
  written from `catalog.py`. `useFormat`'s `courtLabel` tells a court from the others of its
  sport ("BE7 · tập ném 01", in English "BE7 · shooting 01": the app keeps court names in
  Vietnamese in both languages, so the kind's words are in `courtKinds` of the language files)
  and `court` adds the sport ("Tennis S6"). The ticket's subdivision is the one the settings
  name, else the one the account told last (`GET /api/accounts`, refreshed when a run ends,
  "Theo tài khoản"), else Origami; pressing one saves it, keeps the sport if the subdivision
  has it (else its first sport) and takes the first court.
- `pages/management/TicketsPage.tsx`, Vé: a month's tickets, `useTickets(month)`: the month
  from `useMonth` (`months.ts`; `MonthProvider` in `App.tsx` keeps it while another page
  shows), changed by `MonthPicker` from the first month kept,
  `KEPT_MONTHS` before this one as `retention.py` keeps them, to the next booking's month; a
  bar of `FilterSelect`s, dropdowns (React Aria `Select`), for the kind (`TicketKind` in `tickets.ts`: all that hold their slot,
  to come, `toSend`, played, cancelled; this month starts on those to come, another on all),
  the customer and the sport, then the "Chọn nhiều" toggle (`SelectMany.tsx`), an icon with its words in a tooltip,
  on the right of the month; `DayStrip` (the month's days in a row that scrolls sideways, two weeks in sight
  whatever the width, `IconButton` arrows a week either way, a wheel turned sideways; it opens
  with today in the middle, in another month its first day with a ticket; each day a button with
  its weekday, number and a dot while a ticket is to send, how many tickets in its words for
  screen readers alone, a day without tickets faded and disabled) chooses a day, which lists its every ticket, a press again the
  month; then the tickets by day of play under their date ("Hôm nay", "Ngày mai" and "Ngày kia"
  marked; with the kind to come and no day chosen, today and the two days after it in the month
  are listed, "Chưa có vé." under one without), each ticket that holds its slot a `TicketCard`
  of one line, by court (numbers in order) then slot, its edge, ground and hour darker when
  pointed at: its hour on a
  block in the tone of its state (amber while it is to send, green once it went, grey once
  played or passed), its court (`f.courtLabel`, or `f.court` with its sport when the month's
  courts are of several, `findCourt`) and holder (the account, and its customer while several
  show, or the machine that read it), the stamp of a status not plainly booked or used
  (`TicketStamp`, the app's words for `other`), all one button that opens it; while it is to
  come (`toCome`) a check of whether it was sent (an empty ring, a press marking it sent;
  filled green, a press marking it not sent; named "Chưa gửi" or "Đã gửi", what a press does
  in its tooltip; `useMarkManySent`) and an `IconButton` copying its picture (`useTicketCopy` in
  `ticketCopy.ts`); and a `Menu` of the rest: that copy once it is played, save the picture
  (under `photoFileName`), copy the details, cancel it (`TicketCancels`). A day's cancelled tickets fold into one line at its foot, a press listing
  them, listed at once when the day has nothing else. A press on a ticket opens `TicketDialog`
  (a `Dialog`: the ticket and its place in the list on top, the picture between the arrows to
  the ones before and after, a day's cards then its cancelled ones, and at the
  foot, in words, a download link that saves it under `photoFileName`, a copy, the sent mark
  and the cancel); read again after `tickets_saved`. A
  ticket whose slot is still to come has a cancel button there: a question first
  (`TicketCancel`, naming the machine that logs the account in), then how it goes, read every
  2 s (`cancelling.ts`), and how it ended; the customers' quotas are read again once it is over.
  "Chọn nhiều", a `ToggleButton`, puts a box on each card (`selection.ts`: Shift ticks a range
  from the one ticked last, "Chọn tất cả" every one listed,
  Escape unticks them and takes the boxes away; those filtered out count no more, and cancelled
  tickets tick not); `TicketActions` at the foot then copies their details by customer or their codes, copies their pictures one
  after another, the last first, `PICTURE_GAP_MS` apart, so Windows' clipboard history (Win+V)
  lists each in the list's order (`copyPictures`), saves their pictures in one zip
  (`photosUrl`), marks them sent or not, and cancels those still to come in one go:
  `TicketCancels`, an `alertdialog`, asks first, naming each ticket, then shows how each goes
  (`useCancelRun`, `useCancelProgress`), with a stop and a cancel again of those that failed
  (not of those the app found too late to cancel, `TOO_LATE`, told "Quá giờ hủy"); Escape
  closes it only while no cancel runs, and it shows by itself while one does. The address keeps
  the customer chosen (`?customer=`, by name).
- `pages/management/CustomersPage.tsx`, Khách: who the customers are and their logins, with no
  month (what the accounts have left shows on Hạn mức, their tickets on Vé): `CustomerList` with
  its search beside a button that adds a customer and one that opens `CustomerFile` beside the
  list (its heading for screen readers alone, as the page's title names it), the export and the
  import with what a file changes shown before it is applied; `customerSearch.ts`: by name and
  facts without Vietnamese marks, an account by its name or, for digits, its phone number; and
  `CustomerDetail` beside it, the one in the address, `?customer=`, else the first found: who
  they are, then their accounts, each with its mark (`AccountMark.tsx`, `initials.ts`: the
  initials of its name, up to three characters of a code, a key without a name), its phone
  number whole with a copy button that turns into a check, and `LoginRefused` while its saved
  password is refused. One
  form is open at a time, under what it changes, an account's filled with its saved login, read
  then and kept nowhere else; the form of a customer or an account there is holds its removal,
  which asks first (`RemoveQuestion`, an `alertdialog`), naming the accounts lost and the
  machines left without one, and goes back to the form when kept. `useQuotaProgress` reads the
  customers again while a quota read goes on, so a refused password shows.
- `pages/management/QuotaPage.tsx`, Hạn mức, laid out as Vé (a panel filling the window,
  `App.tsx`): the month of `useMonth` too, then a card per account under its customer
  (`QuotaCard.tsx`): its name with its phone number below (the phone alone when it has no
  name), what it has left of one sport as a number (grey at none) and grey steps
  (`--color-meter`), its mark in a round (`markOf`: a red lock when none is left, an amber
  warning at one), marks for
  no saved password and a refused one, and how it goes in a read (`quotaRefresh.ts`); words only
  on hover and for screen readers. `quotaBoard.ts` holds what shows: every sport of the
  subdivisions the machines book in, then any other read in the month (the one machine 1 books
  chosen first), what each account has left of it (`quota.ts` `readingOf`: a read counts every
  ticket of its month, so a sport it left out has none used; "–" while the month was not read),
  the filters by customer and account (not full, on no machine), and which accounts machine 1 can
  read (`canRead`: a saved login not refused, and the sport chosen not used up for good). "Chọn nhiều" (`SelectMany.tsx`, shared with Vé) makes each card
  a React Aria `Checkbox` pressed as a whole (a round tick shows when chosen and on hover; one
  that cannot be read is disabled), with "Chọn tất cả" over them and Escape or "Bỏ chọn" letting
  them go; a bar at the foot counts those chosen and "Đọc hạn mức" asks first (an `alertdialog`:
  the app logs them out elsewhere), then reads them in one go on machine 1. The same bar shows
  how the read goes, a stop that waits for the account being read and a read again of the failed
  ones; nothing is chosen while a read goes on. `useQuotaProgress` reads the customers again
  after each account, here as on Khách.
- `pages/SectionsPage.tsx` holds a page of sections, each at an address of its own, named on
  a switch of links beside its title; what the sections share (whether dry runs show,
  `state.ts`) is kept while another shows. Lịch sử: `HistoryTab` (the runs that started in the
  month chosen, `useMonthRuns`, with the same `MonthPicker` and month as the tickets, real bookings
  unless dry runs are ticked; `?run=` shows one run's slots, steps and log beside
  the list, the newest listed while none is asked) and `StatsTab` (the month's scheduled real runs
  summed by `stats.ts`: by machine, by slot, the reasons of the slots lost summed
  by the words they show in, `byWords`).
- `pages/SettingsPage.tsx`: what holds for the whole PC, set once in a while: the daily booking
  (`DailyRow`, with when the PC wakes and books), the Windows, Zalo and Discord notification
  (switches alone, the Zalo and Discord ones disabled until linked, `SetupSwitches.tsx`), the
  setup steps each done or not and a link to its page, the language (`LanguageSwitch`, a
  `SegmentedControl` that also gives the Windows notification that language), and the version
  with `UpdateButton`. The UI never calls `POST /api/notifications/test` (the route stays for
  the command line and tools).
- `pages/SetupPage.tsx` (`/settings/setup`): the steps of a new PC (`setupSteps.ts`: Windows (the PC kept on
  and its clock), MuMu Player with the machines, the Vinhomes app, Zalo and Discord (either
  chat done once one of them is linked); the
  dry run and the accounts are on the Schedule page, the daily switch in the Settings), each done once every machine the runs book with has what it needs, from
  `GET /api/setup` (read on each visit and focus, never retried, as the backend refuses it
  while MuMu is in use), the keep-on state, the clock sync and the Zalo and Discord links. The list on the
  left ticks the steps done; the step shown (`?step=`, else the first not done, then kept in the
  address so it stays put as its switch is pressed) holds its rows (`setup/StepBody.tsx`):
  `KeepOnRow` and `TimeSyncRow` (the PC step is done once both are on), MuMu Player then
  each machine (shown once MuMu is there, the step done once both are) with `NewMachineRow`,
  `AppInstallRow`, `ZaloBody` (the steps to make a bot and its
  token field, waiting on `POST /api/zalo/link`; once linked, the chat's name, a test message and
  unlinking after a question), `DiscordBody` (the same for a webhook's URL, `POST
  /api/discord/link`).
  An install or a new machine that ends reads the checks again.

## Driver (`android/`)

An instrumentation APK (`dev.courtbooker.driver`), started with `am instrument`. It uses
UiAutomation, like uiautomator2, so only one of them runs at a time; it is not an
accessibility service, which the app refuses (field notes). `tools/build_driver.py` builds it
with the SDK tools into `src/court_booker/assets/court-driver.apk` (committed; a test fails
when the sources change without a rebuild). `driver.py` installs it when its SHA-256 differs,
forwards a port and talks to it; no answer within 10 s per command is
`DeviceNotRespondingError`.

Protocol 2, one JSON object per line each way (`op`, arguments, optional `id`; the reply has
`ok`, `error`):

| `op` | Does |
|---|---|
| `hello` | `protocol`, `version`, `sdk` |
| `dump` | The window as uiautomator2's XML (visible nodes, bounds clipped), with `editable` and `password` on each node |
| `click` `label x y` | Clicks the node labelled `label` nearest (x, y) where it is now (`ACTION_CLICK`, else a touch at its middle); `clicked` false when gone |
| `click_at` `x y` | The same for the smallest clickable node at (x, y): unlabelled elements |
| `set_text` `x y text` | Sets the text of the smallest editable node at (x, y) (`ACTION_SET_TEXT`); `set` false without one. The text, maybe a password, is never logged |
| `back`, `swipe x1 y1 x2 y2 ms` | Injected key or touch |
| `current` | Package of the active window |
| `stop` | Ends the driver |

## Tests

- External effects are injectable; nothing in the suite touches a device, adb, the network,
  Task Scheduler, MuMu, PowerShell or the Windows vault. `tests/conftest.py` points
  `COURT_BOOKER_HOME` at a temporary folder and keeps the logins in memory.
- `tests/test_flow.py`: `FakeApp`, a scripted app (screens as node lists, taps and Back switch
  screens), with a fake clock; `in_english` turns it English. A full round costs 16 commands.
- Backend tests are in `tests/api/` (skipped without FastAPI); UI tests sit beside the code.
