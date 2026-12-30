# vh-tennis-booker

[![CI](https://github.com/servedbyhau/vh-tennis-booker/actions/workflows/ci.yml/badge.svg)](https://github.com/servedbyhau/vh-tennis-booker/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/python-3.9%2B-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Code style: Ruff](https://img.shields.io/badge/code%20style-ruff-261230)

Books a sports court in the **Vinhomes Resident** app the moment bookings open, while its
owner sleeps.

**The problem.** The app opens each day's courts at 06:00, and the popular slots are gone
within seconds. Booking by hand means being awake, and fast, every morning.

**The approach.** A Windows scheduled task wakes the PC shortly before 06:00, starts the MuMu
Player Android emulator and taps through the app's own booking screens, as a person would.
Python reads each screen in one accessibility dump and finds every button by its label; a
small Android instrumentation driver written for the project does the taps, with
uiautomator2 as a fallback. It uses no private API and does not modify the app.

**The result.** It has booked real courts at 06:00 since 2026-10-10, since 2026-11-22 with
three MuMu instances side by side, each with its own account, court and slots; the first slot
usually has its ticket five to six seconds after the start. Beside the booking engine there is a
local FastAPI backend and a React and TypeScript UI, in Vietnamese and English, for the
settings, the schedule, the people booked for with their accounts, the tickets and the history of
every run, in a Tauri window.

It books tennis and the other courts a subdivision offers (multi-purpose, volleyball, table
tennis, basketball, football, pickleball, badminton), for the Origami and BS subdivisions so
far. It installs as a Windows app from one installer, with no Python needed, and updates
itself with one button.

> [!IMPORTANT]
> An educational, personal project, not affiliated with or endorsed by Vinhomes.

![The Overview: the last 06:00 run, each machine with its account, court, every slot booked or
not and the day of play, then the next run, each machine with its account, court, slots and day
marked ready or not](docs/img/today.png)

<sub>The Overview. All screenshots show made-up data.</sub>

## Highlights

- **Unattended and on time.** The PC wakes from sleep, and the run keeps NTP time on a
  counter Windows does not set, so the first tap goes out 0.1 s after 06:00:00.
- **One read per screen.** Each screen is one accessibility dump (about 13 ms) searched
  locally, so waiting for a screen and finding its button cost the same single read.
- **Reports only what the app showed.** A slot counts as booked only once the app shows its
  ticket (the booking confirmation); otherwise the round fails with the app's own message,
  or as "outcome unknown", never as booked.
- **Built for a slow app and a fragile emulator.** A tap the app ignores is repeated and a slow
  screen is awaited up to 30 s. Until two minutes before the start, whatever fails is repaired,
  a frozen emulator by restarting it; during the rounds one ends the run after 60 s instead of
  hanging until the next morning.
- **Books with the right account.** Before the start a run reads the phone number logged in, and
  logs out and in again if it is not the chosen account's; one that cannot be sure books nothing.
- **Tickets at hand.** After the rounds the app's own list of tickets is read and each new ticket
  pictured with its QR code, kept by customer through the month of its day of play. The
  tickets themselves, with each status they took and when, stay the 12 months before too, as
  do the runs.
- **The quota in sight.** After the tickets, a run counts on the app's history page what the
  account used of the month's 8 bookings and the day's 2; the customers' accounts and each
  machine's card show what is left. Every evening at 21:05, once the app takes no more bookings that day,
  machine 1 reads it again, logging in each machine's account in turn and then each
  customer's account that has not used its month up for good (an account not read is read
  again, then on machine 2; a PC that was off at 21:05 reads once it is on, until 04:00), so a ticket cancelled during
  the day (by hand on a phone, or by the management after rain) is counted and shows
  cancelled. A full month is up for good only once none of its tickets can still be cancelled:
  each is played, and was read from 18:00 the day after (rain cancels come that morning). The other
  machines are not started; their app logs their account in again at the next run. When the next run would have too few, a notification,
  the machine's tab and its account say so (how many it books, how many are left), and the
  list of accounts to choose from shows what each has left of the sport the machine books, so
  another account can be chosen in time. A run never puts another account on a machine by
  itself; when a read finds the account a machine books with has the next run's month all
  used, for now or for good, it takes the account off that machine and says so in a
  notification, and the machine books nothing until another account is chosen.
- **Several accounts at once.** Each extra MuMu instance books with its own account, court
  and slots, in a process of its own, so one that fails holds up no other.
- **Tested without a device.** Fakes replace the emulator, ADB, the clock and Task
  Scheduler; CI runs Ruff, pytest on Python 3.9 to 3.14, and the UI's checks, tests and
  build.

## How it works

```mermaid
flowchart TD
    A["Home: tap Tiện ích"] --> B["Utilities: tap the sport's tile, e.g. Sân Tennis"]
    B --> C["Calendar: pick the date and slot, tap Tiếp tục"]
    C --> V["Venues (Chọn phân khu), if shown: tap the venue"]
    V --> D["Courts: tap the court"]
    D --> E["Booking details: tap Tiếp tục"]
    V -->|one court: the app opens it| E
    E --> F["Confirmation: tick the consent, tap Xác nhận"]
    F --> G["Ticket: booked"]
    G -->|Back, next slot| B
```

The app is built with Flutter, which publishes its widgets to Android's accessibility tree
with their text in `content-desc`. The booker reads each screen in one dump, finds the
buttons by their labels, and the driver finds them again in the current tree before
clicking. Coordinates distinguish duplicate labels and locate unlabelled controls; the
uiautomator2 fallback taps the points from the dump. A page with a single choice (one
venue, one court) passes on to the next by itself, and the booker goes on from whichever
page it reads. Each slot in `config.toml` is booked
in its own round, and one Back from the ticket returns to the utilities list for the next
one. The app may be set to Vietnamese or
English: the booker tells which from the first screen and uses that language's labels. The
Vietnamese labels live in `config.toml`, so a change of wording in the app needs no code
change; the English ones are built in.

A real 06:00 run, abridged (times are the PC clock, which was 0.161 s behind: the first
tap went out at 06:00:00.001 and is logged once the calendar showed):

```text
05:50:02.583 INFO    court-booker 0.6.1
05:50:02.718 INFO    Clock offset +0.161 s
05:50:04.894 INFO    Launching MuMu instance 0
05:50:29.704 INFO    Android started after 24.8 s
05:50:38.583 INFO    Ready on the home screen
05:59:00.694 INFO    Tapped 'Tiện ích'
05:59:59.839 INFO    Round 1/2: 15:00 - 16:00
06:00:01.427 INFO    Tapped 'Sân Tennis'
06:00:01.594 INFO    Selected date 2026-10-18
06:00:03.360 INFO    Selected slot 15:00 - 16:00 (0 swipe(s))
06:00:05.954 INFO    Tapped 'S6 - Sân tennis'
06:00:06.232 INFO    Confirmation page: 2026-10-18 15:00 - 16:00 on S6 - Sân tennis
06:00:06.439 INFO    Accepted terms
06:00:07.979 INFO    Booking confirmed
06:00:07.981 INFO    Round 2/2: 16:00 - 17:00
...
06:00:10.564 INFO      OK   15:00 - 16:00  booked  (8.1s)
06:00:10.564 INFO      FAIL 16:00 - 17:00  Court S6 - Sân tennis is fully booked  (2.6s)
```

Further reading:

- [docs/how-it-works.md](docs/how-it-works.md): reading a Flutter app from the outside,
  navigation, lessons learned
- [docs/architecture.md](docs/architecture.md): what each module, backend route and UI part
  does
- [docs/field-notes.md](docs/field-notes.md): the facts about the app and the emulator the
  code relies on
- [docs/roadmap.md](docs/roadmap.md): the goal, what is left and the situations handled

## Install

What you need:

- A Windows 10 or 11 PC that stays on or asleep at night, never shut down (a PC that is off
  cannot be woken), plugged in and signed in to Windows (a locked screen is fine).
- [MuMu Player](https://www.mumuplayer.com/). The app's **Setup** page installs the Vinhomes
  Resident app in it from an APK or XAPK file you downloaded (or install it from Google Play),
  and you log in to your resident account in it once.

Then:

1. Download **[CourtBooker-setup.exe](https://github.com/servedbyhau/vh-tennis-booker/releases/latest/download/CourtBooker-setup.exe)**
   from the [newest release](https://github.com/servedbyhau/vh-tennis-booker/releases/latest).
2. Run it. The installer is not code-signed, so Windows SmartScreen may say it protected your
   PC: choose **More info**, then **Run anyway**. It installs for you alone, without
   administrator rights.
3. Open **Court Booker** from the Start menu, and go through the **Thiết lập / Setup** page
   from top to bottom: it checks each step and says what is left.
4. On the ticket, choose the subdivision, the sport, the court and up to two slots, in the
   order you want them.
5. In the **Settings** beside it, turn **Auto-book** on. Every morning the PC wakes at the wake
   time and books at 06:00; the window does not need to be open.
6. To check the setup first, press **Dry run** between 06:05 and 21:00, while the Vinhomes app
   takes bookings (optional; the button waits outside those hours). It walks the whole booking and stops before the final
   confirmation, so nothing is booked.

If the PC did not wake one morning, the daily task runs as soon as the PC is on: before 06:00 it
still books. **Book now** beside **Dry run** books by hand, from the wake time to 21:00: before
06:00 it gets ready and books at 06:00, after it at once.

The app is in Vietnamese by default, English is one click away.

### Update

The version installed shows in **Cài đặt / Settings**. When a newer version is out, the top
of the window shows **Update to x.y.z**. One press downloads it, installs it over the app and
opens it again; your settings, history and morning booking stay. The button waits while a run is going on and around 06:00.

### Uninstall

In Windows Settings, open **Apps**, find **Court Booker** and choose **Uninstall**. This removes
the app and its morning booking. Your settings and history stay in
`%LOCALAPPDATA%\CourtBooker` (with the logs of every run, in `logs`); delete that folder to
remove them too. Switch **Sync to standard time** off before uninstalling: the uninstaller
has no administrator rights to remove the clock task (it is harmless if left).

## Using the app

The app has seven pages, one per task, in the bar on the left: **Tổng quan / Overview**,
**Lịch đặt / Schedule**, **Vé / Tickets**, **Khách / Customers**, **Hạn mức / Quota**,
**Lịch sử / History** and **Cài đặt / Settings**. On a window under 1280 wide the bar keeps only their icons. A number in
red on **Overview** counts what would stop the next 06:00 run.

- **Tổng quan / Overview**, shown first, is only to look at. On a new PC it opens with how many
  setup steps are left and a button to the next one. Then two tables alike, a row per machine
  with a mark before its name, its account, court and slots, and the day of play: the **Last
  run** (the newest 06:00 run; the mark says all booked, some or none, each slot booked or not,
  why on hover; the machine's name opens its run, **See tickets** its tickets), then the **Next
  run** (the mark says ready, to check, not ready, or not booking that day, why on hover). What
  stops the whole PC
  (the daily booking off, Windows keeping the PC from waking, no MuMu Player) shows above it in
  one line that leads where it is set right; the rest is set right on the Schedule page (**Edit
  schedule**). How the slots are spread is yours to arrange: two machines on the same court
  and slot, or more slots than an account has left, are not warned of, as one falls back on the
  other.
- **Lịch đặt / Schedule**: a card per machine on the left, one for each MuMu instance on the
  PC, three at least: its name with a mark before it (ready, to check, not ready, or off; why on
  hover: its MuMu instance or the Vinhomes app missing, why its account was taken off, its quota
  not read again lately), a button that opens its MuMu to see its screen, its switch (whether it
  books; the first always does; switching on one whose MuMu instance is not on the PC yet leads
  to the setup, where it is made), and under them the account it books with (its name and phone
  number, and how many slots it has left this month). A press on the
  account opens a window named for the machine: the customers on the left, with a search by
  name or phone number, the chosen customer's accounts on the right, each with how many it has
  left and when it was read on hover and, when another machine uses it, that machine's number;
  one press books with it (an account another machine uses moves after a question). An account
  with one booking left this month shows an amber warning (too few for a morning's two slots);
  one with the month's bookings all used shows a red lock and cannot be chosen: on hover, whether
  a ticket may still be cancelled or refunded for rain, as it opens again then, or none can. A
  press on the machine shows its **ticket** on the right, a card drawn like a ticket: on top
  what is set, the play day, court and slots; below, the subdivision, the sport, the court and
  up to two slots to choose, each press saved at once. During a run the ticket shows the steps as they happen; those of the 06:00 race (from
  a minute before to the last slot) show once it is over, so writing them takes nothing from
  the booking. Under the cards, **Run now**: a dry run and **Book now**, with every machine
  switched on (one with no account chosen books nothing, by hand either), and when the last
  dry run went with a mark (why it did not pass on hover).
  Before booking, a run reads the phone number logged in on the machine's Vinhomes app, and
  logs out and in if it is not the chosen account's, trying the password once; a machine that
  cannot be sure books nothing.
- **Cài đặt / Settings**, what holds for the whole PC: the daily booking switch (it creates or
  removes the Windows task; a dry run is not needed first), the Windows notification and the
  Zalo and Discord notifications (switches alone; each waits for its link in the setup), the
  setup's steps with whether each is done, the language (Vietnamese or English) and the version.

The **Thiết lập / Setup** page, opened from Settings or from the Overview, holds what a new PC
needs once, in five steps from top to bottom, each checked by the app (a tick once done, and how
many are; **Check again** reads them anew). It opens on the first step not done:

1. **Windows**: **Keep the PC on**: plugged in, no sleep, no hibernation, closing the lid does
   nothing; when the screen turns off stays yours to set (a dark screen stops nothing), but on a
   PC with Modern Standby, where it would put the PC to sleep; off gives back the PC's own power
   settings. **Sync to standard
   time** beside it: the Vinhomes app opens its bookings by the emulator's clock, which takes
   the PC clock when the emulator starts, so the PC clock is set to time.google.com a minute and
   half a minute before the wake time each morning. Switching it on or off needs administrator
   rights: Windows asks once, answer **Yes**.
2. **MuMu Player**: installed, or where to get it; once it is, each machine: its MuMu
   instance (the app gives each 2 cores, 2 GB and a 540x1600 screen when it runs), with a button that opens it to see its screen (launched, or its window
   brought to the front); one not made yet has a button that makes it, a copy of the first machine's
   with the Vinhomes app, set up to book (about two minutes), or says the PC lacks the RAM or
   the disk for it.
3. **Vinhomes app**: a button that installs it from a file (an APK or XAPK you downloaded:
   installed on every MuMu instance once its signature is the app's own), then whether each
   machine has it. A machine that has been off since it was last checked is not known: its
   button opens it.
4. **Gửi về Zalo / Send to Zalo**: after each real run, the same short report as the
   Windows notification (the day, the court, how many slots and which were booked, e.g. "✅ T3
   01/12 · S6 · 2/2" then "18:00–19:00, 19:00–20:00") and the picture of each ticket booked come
   to your Zalo, to forward to customers; the details are in Court Booker. It goes through a bot of your own, free, with only your Zalo account (no other
   sign-up, though Zalo may first ask you to verify your identity, eKYC): in Zalo find **Zalo Bot Manager**, press **Tạo bot** (its name starts with "Bot";
   Zalo sends you its token), send the bot any message, then paste the token here and press
   **Kết nối / Link**. The bot writes back at once; the step then names the chat, with a test
   message and unlinking. The token stays in Windows Credential Manager.
5. **Gửi về Discord / Send to Discord**: once every machine is done and its tickets saved
   (about 06:03), one message for the whole run, posted to a channel of your own Discord
   server, instead of (or as well as) Zalo; one of the two is enough. Its first line, all your
   phone shows, gives the day and how many slots were booked (e.g. "Lịch sân T6, 12/12/2026
   · Thành công 4/5 ca"); below, coloured green, yellow or red, a block per machine (its court
   and customer first, then the machine and account; then each slot, earliest first, with its
   ticket's code, or why it failed; a tap copies a time or a code), and the tickets' pictures. Free, no
   identity check: in Discord create a server (the **+** on the left), then on a channel press
   **Edit Channel → Integrations → Webhooks → New Webhook → Copy Webhook URL**, paste the URL
   here and press **Kết nối / Link**. A test message comes at once; install the Discord app on
   your phone to be told of each. The URL stays in Windows Credential Manager.

Two pages hold what was booked and for whom:

- **Vé / Tickets**: a month's tickets, this month at first: the arrows beside the month go
  back through the months kept (and on to next month's near its end); the month chosen stays
  while another page shows. On the right of the same bar, lists that drop down pick which
  tickets (all, upcoming, not sent yet, played, cancelled; this month starts on those to come),
  whose (every customer or one) and which sport, each button showing the choice in force, then
  the **Chọn nhiều / Select several** icon. Under it the month's days run in a row, two weeks
  in sight (the arrows either side, a wheel or a swipe move it; it opens with today in the
  middle), each with its weekday and a dot while a ticket is not sent yet, a day without
  tickets faded; a press on a day lists its tickets alone, the cancelled ones too, a press
  again the whole month. Then the tickets by day of play, under their date ("Today",
  "Tomorrow" and "In 2 days" marked; those to come always list these three days, "No tickets
  yet" under one without), by court and then hour, a card of one line an hour, which stands
  out when pointed at: its time ("18:00–19:00") on a block in amber
  while it is to send, green once sent, grey once played, its court (its sport named only when
  the month holds several) and whose it is, with the ticket's status when it is not plainly
  booked or played (processing, not used, or the app's own words for another), read again at
  06:00 and 21:05. While the ticket is to play, a check on its card says whether it went to its
  customer (an empty ring, or filled green once sent), a press changing it, and the icon beside
  it copies its picture; the ⋯ button holds the rest: save the picture, copy the details,
  cancel it.
  A day's cancelled tickets (in the Vinhomes app by hand, or by the management after rain, seen
  from the next quota read on) fold into one line at its foot, "1 đã hủy / 1 cancelled", a press
  listing them. A press on a card opens its ticket's picture (the arrows move to the others
  listed), where a button marks it sent or not,
  with its QR code, and buttons save it as a file and copy it, to paste it where it is sent. A
  ticket still to play has a button that cancels it in the Vinhomes app, after a question:
  machine 1 logs its account in, cancels it (about a minute) and logs its own account in again,
  and the quota comes back; the app logs that account out on its other machine or phone, whose
  next run logs it in again. "Chọn nhiều / Select several" puts a box on each card (Shift
  ticks a range, "Chọn tất cả" every one listed, Escape ends); a bar at the
  foot then copies the tickets ticked, by customer or their codes alone,
  to paste in Zalo, copies their pictures one after another (with Windows' clipboard history
  on, Win+V in Zalo pastes each), saves their pictures in one zip, marks them sent or not, or
  cancels those still to play in one go, after a question that names each, showing how each
  goes, with a stop and a cancel again of those that failed; a ticket cancelled is pictured
  again as the app shows it, "Đã huỷ", in place of its old picture. Not from half an hour
  before the wake time to 06:05 (a cancel going on stops before its next ticket then), nor while
  a run uses that machine. They are read from the Vinhomes app at 06:03,
  once every machine has booked, and stay on this PC, the pictures in
  `%LOCALAPPDATA%\CourtBooker\tickets`, through the month of the day of play; the tickets, with
  each status they took and when, stay the 12 whole months before the current one too.
- **Khách / Customers**: the people or groups you book for, each with who speaks for them and
  the Vinhomes accounts they gave. Each account shows its initials, its whole phone number with a
  button that copies it (a check once copied) and "Wrong password" in red while the Vinhomes app
  refuses its saved password (save the new one in its form). What an account has left shows on
  Quota, its tickets on Tickets. A customer's or an account's form holds the button that removes
  it, which asks first. A search over the list finds a customer by name or
  contact, or an account by its name or phone number (marked once found). The passwords are
  kept by Windows (Credential Manager) for your Windows account; an account's form shows its
  own. The customers export to an Excel file (an account a row, the passwords only when ticked:
  to keep a copy or move them to another PC), and a file in the same columns, such as the
  template, imports many at once: what it adds, changes and leaves out (with why) shows first. A
  customer is found by name, an account by phone number; a known number gets the file's name
  and password.
- **Hạn mức / Quota**: a card per account under its customer, a month at a time (the same
  month as the tickets): its name and phone number, what it has left of the sport chosen as a
  number and a bar, an amber warning at one left and a red lock when none is (why and when it
  was read show on hover; an account whose month was read without a ticket of the sport has all 8 left). Filter
  by customer, sport (every sport where the machines book) and account (not full, on no
  machine); press "Chọn nhiều / Select several", then the cards of the accounts to read (or
  "Chọn tất cả", every one shown), and machine 1 reads their quota again in one go, about a
  minute each, after asking
  (it logs each in, then its own account again; the app logs them out on their other machine or
  phone), showing how each goes on its card, with a stop after the account being read and a
  button that reads the failed ones again. Not from half an hour before the wake time to 06:05
  (a read going on stops before its next account then), so a booking machine's account is never
  logged out after its morning run logged it in.

On the **History** page, two sections, each a month at a time (this month at first, with arrows
back through the 12 months kept):

- **Lượt chạy / Runs**: the runs that started in the month, each in two lines, its play day, court and count ("2/2"), then every
  slot booked or not and when it started (real bookings, dry runs on request); a press shows the
  reasons, the steps and the technical log beside the list. A booking that stopped on a failure the
  app did not explain also saved a screenshot of MuMu in `%LOCALAPPDATA%\CourtBooker\logs\screens`.
- **Thống kê / Statistics**: what the month's 06:00 runs tell: the share of slots
  booked by machine and by slot, how long a slot booked took on average, and why slots were lost.

<p>
  <img src="docs/img/schedule.png" width="49%" alt="The Schedule page: a card per machine on
  the left, each with its state, switch and account, and the dry run under them; machine 1's
  next booking on the right: the play day, the court and two slots, then the subdivision,
  sport, court and slots to choose">
  <img src="docs/img/tickets.png" width="49%" alt="The Tickets and customers page: its
  three sections as one switch, filters by customer and not sent, then the tickets by day of
  play, each account's on a card with its slots, court and status">
</p>

## Project layout

```text
src/court_booker/       booking engine and command line: emulator, ADB, flow, clock, history
src/court_booker/api/   FastAPI backend, which also serves the UI in the installed app
ui/                     the UI: React, TypeScript, Vite
desktop/                the window and the installer: Tauri, Rust
packaging/              the PyInstaller build of the engine and backend
android/                the instrumentation driver that taps in the emulator
tests/                  Python tests with a fake device, ADB, clock and Task Scheduler
tools/                  app build, release, screen inspector, OpenAPI export
docs/                   how it works, architecture, field notes, command line, roadmap, spec
```

[docs/architecture.md](docs/architecture.md) says what each module does.

## Development

```bash
git clone https://github.com/servedbyhau/vh-tennis-booker.git
cd vh-tennis-booker
pip install -e ".[dev,app]"
pre-commit install
pytest
cd ui && npm ci && npm test
```

[docs/command-line.md](docs/command-line.md) runs the engine, the backend and the UI from the
clone, with every command, setting and exit code. When the app changes its screens,
`python tools/inspect_screen.py --near "Tôi đã hiểu"` prints the elements around a label.
[CONTRIBUTING.md](CONTRIBUTING.md) covers the checks, conventions, branches, building the app
and releases.

## Roadmap

The 0.x versions go through four phases toward 1.0.0: it runs, it handles every situation,
it is fast, it is friendly to use. 1.0.0 is the first complete version: the desktop app with
its installer and update button, which books every morning ([changelog](CHANGELOG.md)).
See [docs/roadmap.md](docs/roadmap.md).

## Credits

The UI ships the font [Inter](https://github.com/rsms/inter) (© 2016 The Inter Project
Authors), under the [SIL Open Font License 1.1](https://openfontlicense.org), through the
[Fontsource](https://fontsource.org) package. Its icons are [Lucide](https://lucide.dev)'s
([ISC](https://lucide.dev/license)), through `lucide-react`.

## License

[MIT](LICENSE)
