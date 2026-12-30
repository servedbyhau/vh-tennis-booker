# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/) and the project
uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed
- The Schedule page says less: no line under its title, each machine's state a mark before its
  name with why on hover, "No account chosen" alone, and "Run now" in place of "Try it first",
  its last dry run as its day, time and a mark. In the choice of an account, none shows a count
  or a "?" any more: a red lock when its month is full (for now or for good alike), an amber
  warning at one left, what it has left and when it was read on hover, and the machine that uses
  it as a machine icon and its number. The account in use shows its count, with the warning at
  one left, or the lock alone.
- A logo of its own: "courtbooker", its "o" a clock at 06:00, with the version installed beside
  it at the top of the side bar; the narrow side bar and the app's icon show the clock alone, on
  blue.
- How the slots are spread is the user's to arrange: two machines on the same court and slot,
  or more slots than an account has left, are no longer warned of (on the Today and Schedule
  pages, by the account, or by a Windows notification after the run or at 21:05), as each falls
  back on the other; the run books them as before.
- The Today page is now the Overview ("Tổng quan"), only to look at: no date under its title and
  no summary figures, then two tables alike, "Last run" and "Next run", a row per machine with
  a mark before its name (its slots booked, or its state), its account, court and slots, and the
  day of play; why a slot failed or a machine is not ready shows on hover; no fix buttons and no
  tickets column, one button each ("See tickets", "Edit schedule"). What stops the whole
  PC shows in one line leading to where it is set right.
- On the Schedule page, what stops a machine shows under its name, leading to the page that sets
  it right when that is another.
- The data folder keeps what it records in words (the tickets with each status they took, the
  runs with their slots, events and log lines) the 12 whole months before the current one, in
  place of the tickets through the month after and the runs for ever; a ticket's picture stays
  through the month of its day of play, in place of until that day. The tickets of one month can
  be asked for (`GET /api/tickets?month=2026-12`).
- The Tickets page shows a month at a time, this month at first, with arrows back through the
  months kept and on to the next booking's; the month chosen stays while another page shows. Its
  days run in a row over its tickets, two weeks in sight (arrows, a wheel or a swipe move it),
  a dot on a day while a ticket is to send, a day without tickets faded, a press on a day
  listing that day's alone; a filter chooses all, those to come, not sent, played or cancelled. The
  week view and the button that took a cancelled ticket off the list are gone, with
  `DELETE /api/tickets/{code}`: a month shows each of its tickets. "Copy" reads "Sao chép".
- Customers shows who each customer is and the accounts they gave ("Tài khoản", no longer
  "Tài khoản Vinhomes"), with no month: each account
  its initials (a key without a name), its phone number with a copy button that turns into a
  check, and "Wrong password" while its saved one is refused. What an account has left shows on
  Quota, its tickets on Tickets; removing a customer or an account is a button in its form. No
  customer is marked as running out any more.
- Quota ("Hạn mức") is a page of its own in the side bar, by month too, with few words and
  laid out as Tickets: a card per account under its customer, its name with its phone number
  below and what it has left of the sport chosen as a number over a grey bar of the month's 8, a red lock when the month
  is full (for now or for good alike) and an amber warning at one left, and marks for no saved
  password and a refused one, the details on hover. One bar holds the month, filters by
  customer, sport (every sport of the machines' subdivisions, the one machine 1 books first; an
  account whose month was read without a ticket of the sport has all 8 left, here and in the
  Schedule page's choice of an account) and account (not full, on no machine) and "Chọn nhiều":
  each card is then chosen by pressing it, and a bar at the foot counts those chosen and reads
  them in one go on machine 1, after asking (the app logs those accounts out elsewhere). One
  whose sport shown is used up for good, or with a refused password, is not read.
- The History page shows a month at a time too, with the same month as the tickets: the runs
  that started in it, in place of ten days at a time with "Show more", and the statistics of
  its 06:00 runs, in place of the last 30 days. Runs can be asked for by the month they started
  (`GET /api/runs?started=2026-12`), no longer by a number of days.
- "Tickets and customers" is two pages in the side bar, Tickets ("Vé") and Customers ("Khách"),
  with no switch between them; the customer chosen on the tickets stays in the address. The
  customers' search sits beside its buttons, in the
  words of the account picker's.
- The tickets to come list today, tomorrow and the day after ("Ngày kia"), one without tickets
  saying so; a day's tickets go by court, then hour; a card stands out when pointed at.
- Each ticket shows as a card of one line under its day's date: its hour on a block in amber
  while it is to send, green once sent, grey once played, its court (its sport named only when
  the month holds several) and whose it is, a press opening it. While it is to play, a check on
  the card says whether it was sent, a press changing it; the copy of its picture sits beside
  it and the rest (save the picture, copy the details, cancel) in a ⋯ menu. A day's cancelled
  tickets fold into one line at its foot. The filters and "Chọn nhiều" (Select several), an
  icon that puts the boxes on the cards, Escape taking them away, sit on the right of the
  month's bar.
- The Tickets page's filters (which tickets, whose, which sport) drop down from one button
  each, as Windows' lists do, the button showing the choice in force, in place of rows of chips;
  "To come" reads "Upcoming".
- The Tickets page's messages are short: a cancel asks in one line and says how long it takes,
  its failures name the cause alone, and an empty month says only that it holds no tickets.
- Dependencies: i18next 27 with react-i18next 18, jest-dom 8, Ruff 0.17.6, and the UI's minor
  updates (Vite, Vitest, ESLint, Prettier, React Query, React Router, Lucide and others).

### Removed
- An account's tickets of the month listed under it, with
  `GET /api/customer-accounts/{id}/tickets`: Tickets shows every ticket of a month.

### Fixed
- A saved password the Vinhomes app refuses (its owner changed it) is no longer typed in again
  each evening, which could lock the account after 5 wrong ones: it waits until the password is
  saved again on Customers, a Windows notification says so once, and Customers and Quota show
  "Wrong password" on the account. A server error at login is not taken for a wrong password.
- Book now no longer books with a machine that has no account chosen, as the 06:00 run already
  did not: its Vinhomes app could still be logged in with an account taken off it, or with a
  customer's that machine 1 read the quota of, whose bookings it would have used.
- A cancel the Vinhomes app shows late is no longer told failed: the ticket list may still read
  "Registered" over a minute after the confirm, so it is now read again for up to 90 s, not 8 s.
- A cancel or quota read started shortly before the morning run can no longer log a booking
  machine's account out after that run logged it in, which cost the machine its morning: no
  cancel, quota read, app install or new machine starts from half an hour before the wake time
  (05:15 for 05:45) to 5 minutes after the start, their buttons disabled with why, and one going
  on stops before its next ticket or account then.

## [1.3.0] - 2026-12-19

### Added
- "Copy pictures" on the tickets ticked copies each ticket's picture in turn, so with Windows'
  clipboard history on, Win+V in Zalo pastes them one by one, in the list's order.
- A ticket cancelled is pictured again once the app shows it cancelled, its page reading
  "Đã huỷ", and that picture replaces the one taken when it was booked, so it is plain that
  the cancel went through.
- `npm run dev:mock` shows the UI on a made-up backend in the page (MSW: three machines, four
  customers, three weeks of runs, tickets and quota reads), and `npm run e2e` opens every page
  on it in a browser (Playwright) and checks it with axe; CI runs it as the `e2e` job.
- When the Vinhomes app asks to be updated (Google Play's "needs an update" screen, first on
  2026-12-14), getting the app ready updates it: taps "Update", waits until the installed
  version changes (opening the app's page in Google Play once if the download stays pending),
  then starts it again. The run's steps show "Updated the Vinhomes app 1.6.0 → 1.6.2".
- A machine a quota read took the account off says why on the Today page: whose account it
  was, the month it used up ("Full for now" or "Used up") and when (a new `releases` table,
  `released` in `GET /api/status`), until it is given another account.
- The quota page shows when each account's history page was last read in full, or that a read
  failed since and why; locks a sport at the limit "Full for now" or "Used up" as the account
  window does; and opens an account's tickets of the month with each status they took
  (`GET /api/customer-accounts/{id}/tickets`). The Today page warns of a machine whose account
  could not be read again in the last 26 hours.
- The account window locks an account with the month's bookings of the machine's sport all
  used, so no machine is given it: "Full for now" while a ticket may still be cancelled or
  refunded for rain (it opens again then), "Used up" once none can. Each account shows when
  it was last read; the backend refuses a locked one (409 `account_locked`).
- A real run also posts one message to a channel of the user's own Discord server, through
  the channel's webhook, once linked: free and with no identity check, unlike a Zalo bot
  (`/api/discord`, `discord_notification`). Sent once every machine is done and saved, it
  holds the whole run: a headline with the play day (its year too, to search) and how many
  slots were booked, a card coloured by the outcome with each machine's court and customer,
  machine and account, and its slots earliest first (the ticket's code, or why not; times and
  codes copy with a tap), and the tickets' pictures. "Send to Discord"
  in the Setup links it from the webhook's URL and sends a test message; "Discord notification"
  in the Settings switches sending. Zalo or Discord is enough for the Setup's step.
- The tickets page ticks several tickets (Shift for a range, a whole day, all; Escape clears)
  and then copies their details by customer or their codes, saves their pictures in one zip
  (`GET /api/tickets/photos`), marks them sent, takes the cancelled ones off the list, or
  cancels those still to play in one go on machine 1, each account's together, showing how
  each goes, with a stop and a cancel again of those that failed (`POST /api/tickets/cancel`,
  `POST /api/tickets/cancel/stop`, `court-booker cancel <code>...`).
- "Read several accounts" on the quota page reads the quota of the accounts ticked (by hand,
  all, those not full or those on no machine) in one go on machine 1, showing how each goes,
  with a stop after the account being read and a read again of those that failed.
- Every ticket on the tickets page shows its status as the Vinhomes app last showed it, registered
  too, and tells a ticket played ("used") from one whose slot passed unused; neither counts as
  still to send to its customer.
- The Schedule page has a button beside the machine chosen that opens its MuMu, as the Setup's
  machines do.
- Every evening at 21:05, five minutes after the app stops taking bookings, a second daily task
  (`court-booker-evening`, set with the daily task) reads each machine's quota and tickets in
  turn (`court-booker evening`), so a ticket cancelled during the day counts and shows
  cancelled, and notifies when the next morning's run books more slots than are left. A read
  when asked is now for the day the next run books, and a read at the start of a month also
  reads the tickets still to play of the month before.
- Each quota read (before and after the rounds, after a cancel, and when asked) records the
  status of the tickets it reads in the app, so one cancelled there by hand or by the
  management shows cancelled in the tickets list; `DELETE /api/tickets/{code}` takes a ticket
  off the list for good.
- The tickets page shows each account's tickets of a day on a card, the slot large, its edge
  amber while not sent yet (marked sent from the picture) and green once sent; a cancelled ticket shows faded with a
  button that takes it off the list, and the quota section links to a customer's tickets.
- "Sync to standard time" in the Setup's first step sets the Windows clock to time.google.com a
  minute and half a minute before the wake time, waking the PC, so MuMu starts with the right
  time and the app opens at 06:00 sharp; Windows asks for administrator rights once
  (`/api/time-sync`, `court-booker time-sync`).
- A real run sends its outcome and the picture of each ticket it booked to the user's Zalo,
  through their own Zalo Bot, once linked (`/api/zalo`, `zalo_notification`); the bot's token
  stays in Windows Credential Manager.
- "Send to Zalo" in the Setup links the bot from its token, in three short steps, then sends a
  test message and unlinks after a question; "Zalo notification" in the Settings switches sending.
- A Setup page (`/settings/setup`) takes a new PC through four steps, each checked by the app: Windows
  (the PC kept on, its clock), MuMu Player with the machines, the Vinhomes app on each, and
  Zalo; the accounts and the dry run are on the Schedule page, Auto-book in Settings. It opens
  on the first step not done and counts those done.
- The Today page counts the Setup's steps left, and says when a machine that books lacks MuMu
  Player, its MuMu instance or the Vinhomes app, with a button to that step.
- A machine without its MuMu instance says in the Setup when the PC lacks the RAM or the disk
  for one, and its "Make it" button waits (`/api/machines/room`).
- "Book now" beside "Dry run" in the Setup books for real after a question, from the wake time
  to 21:00: before the start time it gets ready and books at it, after it at once
  (`/api/runs/now`).
- The Vinhomes app installs from a file in the Setup: an APK or XAPK downloaded by hand goes on
  every MuMu instance, once each APK in it is signed by the app's own key
  (`court-booker install-app`, `/api/app/install`).
- A "Keep the PC on" switch in the Setup: plugged in, the PC neither sleeps nor hibernates,
  closing the lid does nothing and the screen turns off after 5 minutes (it stays on with Modern
  Standby); Wi-Fi and USB keep full power. Off gives back the PC's own values (`/api/keep-on`).
- Each machine's MuMu instance gets 2 cores and 2 GB, no more and no less, before a run starts
  it, and the setup checks it (`mumu_performance`).
- A machine without its MuMu instance has a button in the Setup that makes it: a copy of the first
  machine's, with the Vinhomes app, set up to book, the PC's RAM and disk checked first
  (`court-booker new-machine`, `/api/machines/new`).
- The customers export to an Excel file, with the passwords when ticked, and a file in the same
  columns (the template, or an export from another PC) imports many at once, what it changes
  shown first (`/api/customers/file`).

### Removed
- The quota read while getting ready (05:46): it changed nothing in the run (the app's own
  quota notice stops the rounds), and the read at 21:05 the evening before gives the same count
  with the day's cancels in.
- The requests section and its routes (`/api/requests`); its table is dropped (schema 10). A
  machine's `days` stay a setting of the config file.
- The machines section: what it showed is on the Today and Schedule pages and the quota
  section.
- The Guide page, its steps to tick and the count of them in the header and the status line;
  its old address leads to the Today page.
- The money section and its routes (`/api/money`); its charges, prices and settings are dropped
  (schema 11), and its old address leads to the Today page.
- `dry_run_passed` of `/api/schedule`: nothing waits for a dry run any more.
- The Telegram summary (`telegram_token`, `telegram_chat_id`): a config that still has them
  loads, and a save drops them.

### Changed
- A plain, professional look in place of the paper one: white cards on a light grey ground,
  the Inter font, blue for links and the main action, and each status like a traffic light
  (green done or ready, amber to look at, red failed; grey for what no longer applies). The
  pages are listed in a bar on the left, with an icon each (only the icons in a narrow
  window). The styles are built on Tailwind CSS.
- The Today page opens with two figures at a glance, how many machines the next 06:00 run will
  book with and how many slots the newest one booked, then a table of each: every machine with
  its account, court, slots and state, and under it what to set right beside the button that
  does it; then each slot booked or not with why in a few words, and whether its tickets went
  to their customer. A machine whose days leave out the next day of play says it will not book.
- The Schedule page shows the machine chosen edged in blue and each choice
  chosen in blue with a tick; the booking's card and the run as it goes are plain cards.
- The Tickets and customers page shows its sections as one switch; a ticket's edge is green,
  amber while still to send. A ticket, a slot and a machine are named by the words they show, so voice
  control finds them (WCAG 2.5.3).
- The History opens on the newest run in place of an empty half.
- The Setup page's title matches the other pages; the step shown is edged in blue, a step done
  is ticked in green, and the last step's button is the page's main one.
- The design tokens are two tiers, palette and meaning: the components' own variables gave way
  to their Tailwind variants, and a test keeps palette and raw colours out of every class.
- The tickets stay through the month after their day of play (their pictures still go once
  it is over), and each status a read sees a ticket take is kept with when (a new
  `ticket_changes` table): booked, played, unused, cancelled by hand or for rain.
- An account a machine books with is taken off it when a quota read (after the run's tickets,
  in the evening, or asked) finds every booking of the machine's sport used in the month of
  its next run, for now or for good; a Windows notification says so, and the machine books
  nothing until another account is chosen. It is not put back when the month opens again.
- In the daily run, a machine with no account chosen no longer books, machine 1 too: it booked
  with whichever account its app had logged in, which on machine 1 may be a customer's that the
  evening read logged in. As the Today page already said, it books nothing; the machines after
  it do not wait for it. Without any saved account the config alone books, as before.
- The UI has five pages, one per task: **Today** (is the next 06:00 run ready, each thing that
  stops it with a button that sets it right, this morning's results, tickets not sent; on a new
  PC, the setup steps left), **Schedule** (a card per machine; the one chosen with its account,
  its ticket and a mark on a slot another machine also books; the dry run), **Tickets and
  customers** (tickets, customers, quota), **History** (runs, statistics) and **Settings** (the
  daily switch, notifications, the setup's steps, the language, the version). The Setup page is
  at `/settings/setup`; every old address leads to the page that now holds it. A number on Today
  in the bar on the left counts what stops the next run.
- On the Schedule page each machine's card holds its state, its switch, the
  button that opens its MuMu and the account it books with (its name, phone number and what it
  has left); a press on the account opens a window named for the machine, with the customers
  and a search on the left and the chosen one's accounts on the right, in place of the list
  that opened in the page. The ticket alone is on the right.
- The tickets, quota, customers and history pages pick with the shared chips, checkboxes and
  segmented control, a list with nothing to show says why and what to do, and cancelling
  tickets asks in a dialog. Every page fits from 1024 wide (the window's minimum, was 1280),
  works with the keyboard and passes axe.
- The UI's controls are built on React Aria Components, so each works with the keyboard and a
  screen reader as its kind should; a component catalog opens with `npm run storybook` (CI
  builds it), and every component's tests check it with axe. The ticket's picture opens in a
  dialog with its name and place on top and its actions in words at the foot; an error says
  what failed with a retry beside it.
- The screens follow one design guide (`docs/design.md`): a status has one of five meanings
  (success, warning, danger, info, neutral), each with its colour, icon and words, so a run
  that booked 1/2 is a warning and a cancelled ticket is neutral; labels and stamps are in
  sentence case, type comes in seven sizes and mono is kept for times, codes and numbers;
  every date is written one way, with its weekday ("T4 14/10" in a list, "Thứ Tư 14/10" in a
  heading); Vietnamese spells hủy and xóa one way, a form is left with "Không lưu" (never
  "Hủy", which cancels a ticket), and "lượt" means a run only.
- The account list of a machine on the Schedule page shows every account at once under its
  customer, chosen with one press, each with what it has left of the sport the machine books
  this month; the account in use shows it too, and when it has fewer than the machine's
  slots, how many it books and how many are left.
- The 21:05 evening read starts machine 1 alone: it logs in each machine's account in turn,
  then each customer's account not known to have used its month up, instead of starting every
  machine's MuMu; a warning of too few left is of the run of the machine the account is on.
  When MuMu stops answering during such a task (a quota read or cancel of several), the task
  brings it back and does that account or ticket again, and ends at once when it cannot.
- Machine 1 reads every account's quota and cancels every ticket: it logs the account in, then
  its own account again, so an account on no machine (switched off after its 8 bookings) is
  read and its tickets cancelled too, and no other MuMu is started (`court-booker quota` and
  `cancel` take `--account`; `POST /api/machines/quota` with the accounts' ids replaces
  `POST /api/machines/{mumu_index}/quota`). A run near the start no longer takes an account a
  task left logged in for its own.
- Buttons follow one design on every page: the small ones inside a row are one size, and
  cancelling a ticket or unlinking the Zalo bot answers in red, as removing a customer does.
- Filters, section names and round icons look alike on every page: a chosen filter (a month, a
  sport) takes a blue edge, a tint and a tick like the booking's choices, and the section tabs
  are one height.
- Keeping the PC on, installing the app and making a machine moved to the Setup page, where
  switching on a machine without its MuMu instance leads. The button that opens a machine's
  MuMu is a power button, also on each machine in the Setup.
- The Windows notification and the Zalo message share one short report: a mark (✅ ⚠️ ❌ ⏹), the
  play day with its weekday, the court and how many slots, then the slots booked; a ticket's
  picture is captioned with its court, day and slot. Reasons, accounts and repairs are left to
  the app.
- The Setup's first step is "Windows", and its clock switch says when it sets the clock. The
  Settings name each machine ("Machine 1", "Machine 2"); the first always books, so only the
  others have a switch.
- The Settings' switches stand alone: "Windows notification" and "Zalo notification", and
  Auto-book without its times under it.
- `GET /api/setup` tells each MuMu instance apart (screen, cores and RAM, the Vinhomes app), the
  app as last seen while the instance is off, and waits around the scheduled run and while a run
  or a task uses MuMu.
- "Dry run" waits outside 06:05-21:00, when the app takes no booking, and says so in its
  tooltip, instead of starting a run that could only find the app closed.
- A morning start the PC missed runs as soon as the PC is on, still booking before the start
  time; the installed app installs the daily task again when it opens, so this applies without
  switching Auto-book off and on.
- The tickets' cards are lighter: two lines, the slot and court then the account, the status only
  when it is not the usual one, a button beside each that marks it sent or not, and each day
  saying how many are not sent yet.
- A run behind the app's closed-hours notice, or before a new date shows, taps again for 15 s
  instead of 60 s (`open_retry_seconds`): a dry run started outside 06:00-21:00 ends in about
  half a minute. A config saved with the old default of 60 s takes the new one.
- Auto-book can be switched on without a dry run first: the dry run is a check to use when
  wanted, and the app no longer asks for one.

### Fixed
- The installer is built with uiautomator2 below 3.8: later releases lack `u2.jar`, which the
  build checks for.
- A ticket too close to its slot to cancel (the Vinhomes app no longer shows "Hủy tiện ích" a
  few hours before) now fails at once, after 3 s instead of about a minute, told "Too late to
  cancel" ("Quá giờ hủy"); a cancel of several offers no cancel again of it.
- The statistics list each reason a slot was lost once, its counts summed ("Hết chỗ" was
  listed once per slot).
- A run the app refused for the quota ("hết hạn mức") reads the account's tickets and quota
  after it, as one that booked does, so what the account holds is known at once rather than
  at 21:05.
- The evening read reads each account it could not read again, once more on machine 1 and
  then on machine 2, and a start missed while the PC was off runs once it is on, until 04:00;
  every pass ends by 05:15. Machine 1 reads and cancels for the customers without an account
  of its own (it then books nothing); "Machine 1 has no account chosen" (`no_machine`) is
  gone.
- A quota read counts only when it is whole: a court's card it cannot read, a known ticket of
  the account it does not see again, or cards the history database could not record make it
  a read that failed, so it is done again and the last whole read stands, rather than a short
  count taken as the truth. A read may take 80 swipes and 150 s, for a month of some 70 cards.
- The evening read no longer skips an account whose month is full while a ticket of it may
  still be cancelled (one still to play, or played and not yet past the morning after, when
  the management cancels for rain), so a slot given back shows the next evening. Each quota
  read counts those tickets (`pending` in its `quota_read` event).
- A login that gets no answer at all (the login screen standing still, no message, for 40 s)
  now restarts MuMu at once and logs in again until 05:58, as MuMu froze that way; it ended a
  machine's run at 05:48 on 2026-12-10. A refused login still stops at once.
- The notice of bills due ("Thông báo thanh toán") that the Vinhomes app shows over the home
  screen after each start is closed with "Bỏ qua"; it stopped the machine getting ready.
- The app's backend no longer fails every request when built with opentelemetry-api 1.46.0,
  which FastAPI's telemetry cannot use yet: that release is held off.
- Logging in again with the saved login no longer stops at the app's notice that the old
  session expired when it comes over the login just sent: it is closed and the login typed in
  once more (a machine logged out during the day could not read its quota at 21:05, and would
  have lost the morning had it shown before 06:00).
- A quota read no longer misses a ticket shown only while the history page still moved after a
  swipe (the app marks its cards not clickable then), which showed a slot more left than there
  was.
- Keep the PC on no longer sets when the screen turns off, nor shows off once it is changed by
  hand: a dark screen stops nothing, so it is the user's to set (on a PC with Modern Standby the
  screen still stays on, as a dark screen puts it to sleep there).
- The window opens maximized and may be 600 high, so its bottom no longer hides behind the
  taskbar on a screen Windows scales (1280 x 900 was taller than a 1080p screen at 125 %).
- The RAM a new machine needs is checked against the RAM installed, not the less Windows may
  use: a PC of 8 GB was refused a second machine.
- While a MuMu instance is made, the bar on the left says so instead of "a run is in progress".

## [1.2.0] - 2026-11-25

### Added
- The money charges the tickets saved before it was there once its section is opened; the golden
  hours are chosen as whole hours in 24-hour time; the quota table names the machines as their
  tabs do.
- A requests section keeps what each customer asks to book (court, slots, days of the week,
  machine, note); applying one sets its machine to book it from the next 06:00 run. A machine
  may book for some days of play only (`days`, 0 Monday to 6 Sunday, each machine its own):
  off that day it neither boots nor books, and the machines after it do not wait for it.
  The machines' cards say their days.
- A statistics section sums the 06:00 runs of the last 30 days: the share of slots booked by
  machine and by slot, the average time of a slot booked, and why slots were lost.
- A money section: each ticket a customer's account books becomes a charge (kept once the ticket
  is gone), priced by a price list of a normal and a golden price a sport, or set by hand; a
  cancelled ticket and a customer booked for free owe nothing. A month's sums, each customer's
  tickets marked paid one by one or all at once, and their statement copied to send
  (`/api/money/...`, schema 8). The overview shows what is left to collect this month.
- A quota section shows every account's quota left of each sport in one table, for the month
  booked for or another month read, little left marked, with a read again on each account on a
  machine; the overview's alert of an account short of quota leads there.
- The tickets show as a list or a week (a column a day, a row a slot), of one sport or every one,
  and every ticket or those not sent yet. A ticket is marked sent to its customer from its
  picture (`PUT /api/tickets/{code}/sent`), and the overview counts those of today and tomorrow
  still to send. Each ticket comes with its sport.
- The management opens on an overview: this month's slots booked at 06:00, the tickets to play,
  the machines booking, every machine in a line, the tickets of the next three days and what to
  look at, each leading where it is set right. A machines section has a card per machine with its
  account, what it books, its quota, its last 06:00 run and its buttons. The customers moved to
  `/management/customers`.
- A timed run logs its opening once the rounds are over: how far the PC clock and Android's are
  from NTP time (Android's read during the warm-up and after the rounds), when the first tap
  came and when the calendar opened, after how many taps (`opening_measured`). Nothing is added
  between 06:00 and the last slot.
- Each machine's Setup has a button that opens its MuMu to see its screen: launched, or its window
  brought to the front (`/api/machines/{index}/open`); not around the 06:00 booking or while a run
  or task uses the machines.
- An account on a machine has a button in the customers that reads its quota again in the
  Vinhomes app, for each sport it plays that month (`court-booker quota [--instance N]`,
  `/api/machines/{index}/quota`). The guide says to cancel a slot not needed in the tickets.
- A ticket still to play has a cancel button in the tickets: after a question, the machine its
  account is on cancels it in the Vinhomes app and its words tell how that went; the ticket and
  the quota are shown again once done (`/api/tickets/{code}/cancel`, `/api/tickets/cancel`).
- `court-booker cancel <code> [--instance N]` cancels a ticket in the Vinhomes app of its
  machine: its page's "Hủy tiện ích", then "Xác nhận" in the question, checked on the history
  page opened again; the ticket takes its new status and that sport's quota is read again. It
  is refused around the scheduled run and while a run uses the machine.
- A run reads what is left of the account's quota for the day it books (8 a month, 2 a day, of
  the sport) on the app's history page, at 05:46 while getting ready and again after the tickets,
  and logs it; it warns when fewer are left than the slots chosen. What it books is the same.
  Each account shows what is left of it in the month booked for, as the last run read it, in the
  customers and in the Setup's list of accounts (`quota` of `/api/customers`). When the next
  day's run has fewer left than its slots, a Windows notification after the tickets says so, the
  machine's tab is marked and its account set off.
- While getting ready, a run reads the phone number on the Vinhomes app's account tab, and logs
  out and in again if it is not the account saved for the machine. It never books with another
  one: a machine that stays in it, or cannot tell, books nothing and says so.
- A management page ("Quản lý" / "Management" in the middle of the header) with three sections: the
  customers (the people or groups booked for, with who speaks for them and the Vinhomes accounts
  they gave), the tickets and the History, which leaves the panel beside the ticket. That panel is
  the Setup of the machine shown, where its account is picked from the customers' in place of typing a
  login; the logins saved before became customers (`/api/customers`,
  `/api/machines/{index}/account` in place of `/api/logins`).
- A guide page ("Hướng dẫn" / "Guide"): the steps to tick for each machine, with the count left in
  the header, and how to use the app, out of the Setup.
- The line at the top no longer says ready while a machine books with no account chosen, or two
  machines would book the same court and slot; their tabs are marked, and the second is told at the
  press that makes it so.
- Removing a customer or an account asks first over the page, naming the accounts and saved passwords
  lost for good and the machines left without one.
- A "Vé" ("Tickets") section: the tickets booked and still to use, of every
  customer in one list by day of play, with their status and whose account they are of; a press
  opens the ticket's picture, which can be saved as a file or copied.
- After a real run that booked, the app's tickets are read from its history page (code, court,
  time, status) and a picture of each new ticket, with its QR code, is saved in the data
  folder's `tickets`. It starts at 06:03, once no machine is booking any more, so MuMu closes
  three minutes or so later than before. A ticket and its picture are deleted once its day of
  play is over.
- Each run and each ticket is recorded with whose account it is of, the customer and the account, so
  it stays known when the accounts change machines; the History and the tickets name them.
- A third machine on the ticket, "Máy 3" (MuMu 2), switched on and off like "Máy 2", so a
  third account books alongside from the UI. Each machine keeps its tab whichever of the
  others is on.

### Changed
- The quota section lists the customers on the left, with a search, marking those running out;
  the chosen one's accounts show what each booked of a sport ("3/8", "Full" at the limit),
  without the machine column. The overview's alert of a machine short of quota opens its
  customer there.
- The Setup's account shows "Account" over the phone number and name in use, without the quota;
  its list asks for the customer first, then one of their phone numbers.
- The customers' page shows each account's whole phone number with a button that copies it, and
  a search finds a customer by name or contact, or an account by its name or phone number. The
  quotas and their read again moved off it: they are in the quota section.
- Every MuMu instance on the PC has its tab, not three only: a fourth or fifth machine is
  switched on in the Setup instead of added to `config.toml` by hand (`/api/mumu-instances`).
- The machines of a run launch MuMu one after another, each once the ones before it in the
  config have booted (75 s each at most), instead of all at once: five booting together left
  0.5 GB of memory free.
- A lighter look: space, soft fills and hairlines part things in place of dark rules; ink is for the
  main action and the page shown. Icons of one set (Lucide) take the place of words on the
  customers' buttons and facts. The management's sections are tabs like the machines'.
- The Setup beside the ticket holds the daily switch, the notification's, each machine's and the
  dry run, which leave the ticket; the account is picked from one list of every customer's, and one
  that another machine books with moves after a question. An account's form shows its saved login.

### Fixed
- The money no longer says a customer has paid it all while their tickets have no price: it
  says how many have none, and the sums say they are not counted yet. The switches of the money
  and requests sections show their words.
- A timed run keeps its history in memory from the warm-up to the end of its rounds and writes
  it after: at 06:00 five machines lost 0.2-0.8 s waiting for each other's writes, and two lost
  their run and tickets from the History. Its steps show once the rounds are over.
- Logging in again waits 20 s for the app to answer instead of 3 s before "Đăng nhập" is
  tapped again, and taps it twice at most: the app was seen to take 11 s, so one login was
  sent three times (the app locks an account after 5 wrong passwords).

## [1.1.2] - 2026-11-19

### Added
- While a timed run waits on the home screen, it checks every minute until 05:58 that the
  app is still in front on its home screen (two commands, no tap), and repairs what broke
  in the meantime: the app closed, a screen it left, the driver lost. A failure while it
  opens the utilities list at 05:59 (as the popup of 2026-11-17) is repaired the same way,
  until 15 s before 06:00, instead of ending the run at the second try.

### Changed
- Getting ready before 06:00 is supervised layer by layer (MuMu, its connection, the driver,
  the app) instead of a fixed number of tries per step: each pass repairs the first layer that
  fails, and the one below it too after 3 failures in a row, until a minute before the warm-up
  (05:58 for 06:00). The app is restarted after growing pauses, as a PC just woken may join
  its network late, and is given 45 s to open instead of 180 s; an Android that gives no
  answer restarts MuMu at once; a lost driver is started again, uiautomator2 after 2 failed
  starts. The app not installed stops the run at once, as a logout without a saved login does.
  Each repair is a step of the History ("Có lỗi khi chuẩn bị, đã tự …"), and the notification
  says how many the run made.

### Fixed
- A frozen or hung MuMu before 06:00 is restarted instead of ending the run: the run asks
  Android's system server (`am get-current-user`), as a hung Android still answered an
  `echo`, and with no answer in 10 s it ends that instance's process, which MuMuManager
  cannot do then, and starts it again (ready on the home screen about 40 s later).
- A run repairs what fails while it gets ready, before 06:00, instead of stopping: a
  MuMuManager command that fails is tried again up to 3 times, 2 s apart (on 2026-11-19
  `control launch` failed once with "nemu-api init failed" and machine 1 booked nothing); MuMu
  not booted in `boot_timeout` is restarted once; a connection to MuMu that fails is made once
  again; the app not reaching its home screen is stopped and opened again, up to 3 tries, a
  timed run's only before its warm-up. A logout and a refused login still stop the run at once.

## [1.1.1] - 2026-11-18

### Added
- A real run that stops on a failure the app did not explain (an unknown screen, the app not
  opening, a login that failed) saves a screenshot in `logs\screens`, named in the log and the
  History, so the next day shows what went wrong. A run that books, a full slot and a dry run
  take none; the 30 newest are kept.

### Fixed
- An update could stop halfway, leaving the new UI on the old engine ("v1.0.1" after the
  update to 1.1.0), when a backend the window had not started was running. The installer now
  stops every process of the app before copying, except a booking going on: then it changes
  nothing and says to update once the booking is done.

## [1.1.0] - 2026-11-18

### Added
- The app shows the installed version beside its name, at the top left.
- A run that finds the Vinhomes app logged out (it logs out when the account logs in on
  another device) closes the notice and logs in again with the login saved for that machine
  under "Tự đăng nhập lại" in the Setup tab, tapping "Đăng nhập" once. The password is kept in
  Windows Credential Manager and never shown, logged or answered by the backend. The driver
  speaks protocol 2 for it (typing into a field); new `[labels]` `login`.

### Changed
- A logged-out app without a saved login stops the run at once with what to do, instead of
  after the 180 s wait for the home screen. The notification and the History tell a logout, a
  refused saved login and an app that did not open apart.

### Security
- The backend refuses requests that a page of another site open in a browser makes it send:
  such a page could start a dry run, and with a name pointed at this PC read or change the
  settings.

## [1.0.1] - 2026-11-17

### Changed
- CI's test job runs on Ubuntu 24.04: `ubuntu-latest` became Ubuntu 26.04, which has no
  Python 3.9.

### Fixed
- A promotion popup over the app's home screen, which Back does not close, failed the 06:00
  run on 2026-11-17 on both accounts; the run now closes it with its X (new `[labels]`
  `dont_show_again`).

## [1.0.0] - 2026-11-03

### Added
- Each release has a GitHub release page with its installer, always named
  `CourtBooker-setup.exe`, and the `latest.json` the update button reads: the `Tag` workflow
  calls the `Desktop` workflow with the tag (`tools/release_assets.py`).
- The app shows "Cập nhật lên x.y.z" in its header when a newer version is out: one press
  downloads it, installs it over the app and opens it again, with the data and the daily task
  kept. It is locked while a run holds the lock and in the quiet time around the booking.

### Changed
- The README is for residents: download, install, set up, update and uninstall, with new
  screenshots; running from a clone, every command and exit code move to
  `docs/command-line.md`.

### Fixed
- Uninstalling the app removes its daily task, which went on waking the PC every morning; a
  task that runs another copy stays, and so does the data folder. The `Desktop` workflow now
  installs, serves without Python and uninstalls on its clean runner
  (`tools/check_installer.ps1`).

## [0.19.0] - 2026-11-03

### Added
- `tools/release.py X.Y.Z` makes the release commit on its `chore/release-X.Y.Z` branch
  after checking the version and the branch, and prints the pull requests to open.
- The `Tag` workflow tags each push to `main` `vX.Y.Z` from its version; tags by hand only
  when it fails.
- One function, `engine_command`, says how to start the engine, so the dry run, a second
  instance and the daily task also start from a packaged app, which has no `python -m`.
- The backend serves the built UI when it sits beside the code, as in the packaged app, and an
  address that is no file opens the UI; development without a build serves `/api` alone.
- `tools/build_app.py` builds the UI, then `packaging/court-booker.spec` the PyInstaller folder
  that runs without Python, with no console: then the backend logs to its file.
- `desktop/` is the app's window (Tauri): it starts the packaged backend, or uses one that already
  answers, and shows its page. The `Desktop` workflow builds the per-user NSIS installer.

### Changed
- The roadmap and field notes record real BS and two-instance bookings on 2026-11-01, and
  successful next-month bookings for both dates opened on the last two days of October.
- CLAUDE.md: commits and pull requests carry no AI attribution (author Pham Van Hau,
  unsigned, no attribution lines).
- Releases come when the 06:00 run needs a change (about weekly otherwise); CHANGELOG
  entries are one short line per change; each fact has one home in the docs, and CLAUDE.md
  links to `architecture.md` and `field-notes.md` instead of restating them.
- The README opens with the problem, the approach and the result, and its highlights are
  shorter; CONTRIBUTING asks docs to be written for someone new to the project.
- The status notes (current state, next task, known issues) move into the repo, in English,
  as `docs/status/`; the local Android lab branch is gone, so CLAUDE.md no longer names it.
- Ruff has one version, the one `pyproject.toml` pins (0.17.3): CI installs that pin instead
  of its own, and pre-commit runs the installed Ruff, so a Dependabot bump needs no second edit.
- The installed app runs the daily booking, since its first real 06:00 run booked 2/2 on
  2026-11-03: a release reaches that run through the installer built from `main`, and the
  runner folder stays only as a way back. `tools/release.py` says so in its last step.

## [0.18.1] - 2026-10-30

### Fixed
- A date in the next month is picked: the day is tapped once the month switched to has slid
  in (its day clickable), and again every 0.5 s while the calendar's "Chọn ngày dự kiến sử
  dụng" prompt stays. At 06:00 on 30/10 the tap landed mid-slide, the app ignored it, and
  the round waited 30 s for slots twice; the new `pick_date` label holds the prompt.

## [0.18.0] - 2026-10-29

### Added
- Tabs on top of the ticket ("Máy 1", "Máy 2") choose the machine the ticket and the Setup tab
  show; each machine has its own app and login ticks, and a red mark tells a machine with
  setup of its own left. "Máy 2" (MuMu 1) is always there: its "Dùng máy này" switch adds its
  `[[instances]]` table (`PUT /api/instances/{mumu_index}`, taking machine 1's choices until
  changed) or removes it; switched off it is pale and counts no setup.

### Fixed
- The ticket and the side panel keep their four rounded corners: the ticket's choices scroll
  inside it, its dry run row staying at the foot, instead of the column scrolling past its
  lower corners; the scroll bars are thin, rounded and arrowless, inside each card.
- Opening the History no longer makes the whole page scroll over a large blank space: the
  list's hidden screen reader text grew the page; every scroll area now holds its own.

### Changed
- Setup needs no button: each run finds MuMu when `mumu_manager` points elsewhere (without
  rewriting `config.toml`) and sets the screen of a stopped MuMu (every instance) to
  540x1600 at 220 DPI before starting it; a running MuMu with another screen is only logged.
  Switching the schedule on (the daily switch, `schedule install`) allows wake timers, and
  the status line says when Windows still blocks them. The Setup tab drops "Court Booker làm
  thay bạn" and its "Thiết lập tự động" button; `court-booker setup [--auto]` stays.
- The result notification's switch moves from the Setup tab to the ticket, beside the daily
  switch on one row, both with a short word ("Tự đặt", "Thông báo"). The switches are smaller
  (36 px, a 24 px knob) and the buttons as tall as the choices (44 px).
- The slots on top of the ticket drop their order badges; the choices below number them.
- The setup guide and the status line name the daily switch by its new word ("bật Tự đặt",
  "turn on Auto-book"); README screenshots retaken.

### Removed
- `POST /api/setup/auto` and the Overview's `setup` field (replaced by `wake_blocked`).

## [0.17.0] - 2026-10-28

### Changed
- A calmer UI: the highlight is a soft sand yellow instead of ball yellow (a paler one for the
  setup guide); every choice has one size and a light edge, and the chosen one an ink edge, a
  tint and a tick instead of a block of ink; slots no longer turn dashed once two are chosen;
  labels and notes use the text font; the top of the ticket is lighter. README screenshots
  retaken.
- The top of the ticket keeps fixed rows: the play day and the court, then the slots on a row
  of their own, so a long court name no longer moves them. The subdivision before the court
  and the line on when the run starts and the PC wakes are gone; a line shows only while the
  daily switch is off.
- In English the UI words the kind of a court ("BE7 · shooting 01", "S10 · half court 03")
  instead of showing the app's Vietnamese ("tập ném 01"); the catalog keeps each court's
  block, kind and number, and the app's names stay as they are for booking.

## [0.16.0] - 2026-10-28

### Added
- The ticket's choices start with the subdivision, Origami or BS, and offer only its sports
  and courts; it follows the account's subdivision ("Theo tài khoản") until one is pressed,
  and the court on top reads "BS · Tennis BE7". The UI's sports and courts come from
  `catalog.py`, as `ui/src/catalog.json`; `GET /api/accounts` gives the subdivision each
  account told last.
- The run tells the account's subdivision from the apartment code on the home screen, at no
  extra command, and records it as an `account_subdivision` step (the code itself is not
  kept). A court of another subdivision is a warning in the log and the Windows notification;
  the run goes on. The history reads the subdivision each MuMu instance told last.
- A catalog of the subdivisions Origami and BS with their sports, venues and courts
  (`catalog.py`). Of several venues the run taps the one the catalog lists the court under,
  so a BS account books a BE or BS court without `venue_keyword`; a court not in the catalog
  still picks its venue by `venue_keyword`. A full venue fails the round at once instead of
  after `timeout`.
- A `subdivision` setting, also per `[[instances]]` table: empty (the default, the
  account's), `origami` or `bs`; a set subdivision must have the chosen sport.
- Field notes on the BS subdivision: its utilities, the venues BE and BS with their courts,
  and how it differs from Origami.
- Field notes on the structure of each utility at Origami (venue, court list, slots, the
  pages the app passes by itself), and the next-month button's label when it is enabled.
- Every sport books with the app set to English: the English tiles of the seven other
  courts are built in, so a run no longer stops on an app in English.

### Changed
- CLAUDE.md, the README, the roadmap and the field notes describe the subdivisions, the
  catalog and its export; CLAUDE.md asks every change to update everything related.
  `venue_keyword` now only picks the venue of a court not in the catalog.

## [0.15.0] - 2026-10-27

### Added
- Field notes on the seven other courts of the Origami subdivision (labels, courts, the
  utilities with a single court), and the plan for them in the roadmap.
- A `sport` setting, also per `[[instances]]` table: `tennis` (the default, so an existing
  config books as before), `multi`, `volleyball`, `table-tennis`, `basketball`, `football`,
  `pickleball` or `badminton`. The run taps that sport's tile on the utilities list; a
  `[labels] utility` set by hand still wins. Only tennis has its English tile so far: a run
  of another sport stops with a clear message if the app is in English.
- Table tennis and pickleball, which have a single court: their court list passes on to
  that court's booking details page by itself, often before a read shows it, as a single
  venue does. The round goes on from the details page wherever it shows, once the page names
  the configured court (another court fails the round).
- A court cut off by the bottom edge, such as the seventh basketball court, is tapped where
  it is, without swiping the list: it is in the tree, and the driver clicks it by its label.
- The ticket offers the sport above the courts, then the courts of that sport; choosing a
  sport saves it with its first court. A court is named by its sport and label everywhere
  ("Tennis S6", "Bóng rổ S8 · nửa sân"), and the Windows notification names a court of
  another sport with its sport ("S6 cầu lông").

## [0.14.0] - 2026-10-26

### Changed
- The ticket is in two parts: above the perforation only what is set, the play day, court
  and slots in booking order, large ("T4 28/10 · S6 · ① 18:00–19:00 ② 19:00–20:00"), and one
  line on when the run starts and the PC wakes; below it the choices, each press showing on
  top at once. The large start time is gone.
- Each run in the History takes two lines: the play day and court with a count ("2/2",
  "1/2", "0/2"; "THỬ" for a dry run) in place of the worded stamp, then the slots and when the
  run started, after a clock (on schedule) or a person (by hand). Why a slot failed shows on
  hover and in the run, which keeps its full stamp.

### Removed
- The play day is no longer a setting: a run always books two days ahead, the newest day the
  app opens at 06:00. The ticket shows the play day above the perforation instead of three
  buttons; `days_ahead` is dropped from the settings, `[[instances]]` and `config.example.toml`,
  and `--days` from the command line. A `days_ahead` line in an existing `config.toml` is
  read and ignored.

### Fixed
- The ticket's column no longer scrolls sideways: the perforation's notches reached past it.

## [0.13.1] - 2026-10-25

### Fixed
- The previous-month button is tapped where it is: its fallback point was on the next-month
  button, so going back a month went forward. Both month buttons are now tapped in their
  middle (`next_month_xy` 0.930, `prev_month_xy` 0.807, measured in the app).
- A date in the next month switches the calendar at once: a month shows only its own days, so
  the 1.5 s wait for the date on the current month is skipped (the last two days of a month
  at 06:00).
- The History names the court the app booked, as its ticket showed it, instead of the configured
  court (until a slot is booked, a run still shows the configured court).

## [0.13.0] - 2026-10-25

### Added
- Booking with more MuMu instances side by side, each logged in to its own account with its
  own settings: an `[[instances]]` table per instance in `config.toml` (its `mumu_index`,
  and its `days_ahead`, `slots`, `court`, `venue_keyword` where they differ; instances are
  added in the file, after their MuMu instance and account are set up). The run starts one
  process per instance that books exactly like a run with one instance, so all of them book
  at 06:00 at the same time, and one that fails or freezes holds up no other. Each has its own log file (`…-mumu1.log`), history
  entry and Windows notification ("MuMu 1 · …"). Without the table a run books as before.
  The runner must be upgraded before the table is added: an older one refuses it.
- The setup checks (`court-booker setup`, the app's setup screen) check the screen and the
  Vinhomes app on every MuMu instance, and auto setup sets the screen of each.
- While instances book side by side the Overview shows a ticket for each ("MuMu 1 · Đang đặt
  cho …"), and the History names the instance of each run beside the first ("· MuMu 1").
  The history database records each run's instance (schema 2; older runs have none).
- With more instances the next booking's ticket starts with a choice of instance ("Máy":
  MuMu 0, MuMu 1); the play day, court and slots shown and saved are that instance's.

### Changed
- Each run also turns off Android notification banners, in the same command that turns
  off animations, so none can drop over the app during a round.

## [0.12.0] - 2026-10-24

### Changed
- The Overview holds the History in a panel beside the next booking; the History and
  Activity screens are gone (their addresses lead to the Overview, and `?run=` still opens
  that run). The panel lists the runs of the last ten days, real bookings unless "Gồm cả
  chạy thử" is ticked, ten more days on request. Each row says what the run booked, its
  stamp ("ĐÃ ĐẶT 2/2", "ĐẶT ĐƯỢC 1/2", "KHÔNG ĐƯỢC 0/2", "CHẠY THỬ ĐẠT"), when and whether it
  ran on schedule or by hand, and each slot booked or not with the reason; a run opens in
  the panel with its slots, every step and the technical log.
- The status line moved to the header, on every screen; while a run goes on it names the
  run in place of the banner over the Overview. The live run no longer links to the
  activity log.
- The next booking's ticket holds the booking settings: the "Tự đặt mỗi sáng" switch, the
  play day (three buttons named by their dates, "Thứ Ba 27/10 · đặt trước 2 ngày"), the
  court and the slots, each press saved at once (no Save or Cancel), and the dry run with
  its last result. The Schedule screen and the Booking tab of Settings are gone (their
  addresses lead to the Overview). At most two slots can be chosen, as the app allows; a
  third press says so. During a booking or a dry run the ticket shows the slot being
  booked, the round, the progress and every step, the choices locked until it ends.
- The status line asks for a dry run, then for the daily switch, before it says "Sẵn sàng
  cho 06:00 sáng mai"; a passed dry run does not turn the switch on by itself.
- The UI is one screen without a menu: the panel beside the ticket has two tabs, Lịch sử and
  Thiết lập. The Settings, Device setup, Notification, Guide and Welcome screens are gone
  (their addresses lead to the one screen). The Setup tab holds three steps the user ticks
  (MuMu, the Vinhomes app, the login; kept in the browser, not checked by the app), auto
  setup in one line with its button, the notification switch (no more sample notification)
  and a short guide; while anything is left it starts with three lines on how to use the
  app, opens first and shows the count of tasks left, which the status line repeats
  ("Còn 2 việc thiết lập"). The UI no longer asks the backend for the setup checks.

- The README's screenshots show the one screen: during a dry run, ready for 06:00 with the
  History, and a first use on the Setup tab.

### Fixed
- The status line no longer says a device setup item is left because an old auto setup ran
  with MuMu closed: only the items auto setup fixes count, and the app's install is the
  user's own tick.

## [0.11.0] - 2026-10-24

### Changed
- The app's quota notice ("Căn hộ đã hết hạn mức đăng ký tiện ích cho phép.") stops the
  run: the round fails at once as "Booking quota used up" (after "Tiếp tục" it waited 30 s
  for the courts), the slots left are skipped without touching the app, and the log, the
  history and the Windows notification say so. A new label, `quota_full` ("hết hạn mức"),
  finds the notice; config.toml needs no change.
- `docs/architecture.md` says what each module, route and UI part does and what must stay
  true (43 KB to 12 KB); the details live in the docstrings.
- The field notes keep the facts about the app and MuMu the code relies on (the verified
  runs table and the dated accounts are gone: test evidence goes in the pull request); the
  roadmap keeps the goal, what is left and the situations; the desktop spec keeps the product
  decisions and the packaging plan; how-it-works is shorter.
- README, CONTRIBUTING and CLAUDE.md follow the trimmed docs: a real booking's results go in
  the pull request's description, a GitHub release page is optional, and CLAUDE.md's current
  state points to the changelog and the session notes instead of repeating them.
- Before the opening, only the first tap on the utility logs "Tapped" at info level (a tap
  every 0.2 s filled the log with them: 121 lines on 2026-10-20); a new line says after how
  many attempts the calendar opened.

### Fixed
- The settings model's description no longer mentions an "Advanced" section; the app
  changes the slots, court and day only.
- The Windows notification names the court the confirmation page showed, the one booked,
  instead of the configured one (the app once booked another court than the one tapped).

### Removed
- The historical specs of 0.2.0 and 0.3.0 (`docs/specs`): the current design is in
  `docs/architecture.md`, the old one in the git history.

## [0.10.0] - 2026-10-23

### Added
- A Windows notification after every run, dry runs too: the booking day, how many slots
  went through, and one line per slot with the court or why it failed, in Vietnamese or
  English. New settings `windows_notification` (on by default) and `notification_language`
  (`vi` by default); they are written to `config.toml` only when changed, so a config saved
  with both at their defaults still loads in a runner of 0.9.1.
- Backend routes for the notification: `GET`/`PUT /api/notifications` read and save
  whether it is on and its language; `POST /api/notifications/test` shows a sample one
  (503 `notification` when Windows does not show it).
- Settings › Notifications in the app: switch the notification on or off and send a test
  one. The notification follows the language of the app: switching the app's language
  saves it too.

## [0.9.1] - 2026-10-23

### Changed
- Documentation aligned with 0.9.0: release and runner status, instrumentation and
  fallback behaviour, bilingual labels, configuration, API coverage and release workflow.
  Mark the 0.2.0 and 0.3.0 specs as historical and distinguish the released browser UI
  from the unfinished desktop packaging. The clock used by the app for opening hours
  remains unverified.

### Fixed
- After the venue ("Origami…") is tapped, the court list is awaited: a read right after the
  tap could still show the venue screen, which was taken for the next one, so the round
  failed at once with "Button not found" for the court (06:00 on 2026-10-23). Each of these
  screens is now known by a label of its own: the venues by "Chọn phân khu" (a single
  venue is tapped whatever its name; `venue_keyword` picks one of several), the court list
  by "Chọn vị trí/dịch vụ", the booking details page by "Số lượng cư dân", each with a new
  default in `[labels]`; the court and "Tiếp tục" are then awaited on them. In English the
  three labels read "Select subdivision", "Select place/service" and "Number of residents".

## [0.9.0] - 2026-10-20

### Added
- Booking with the Vinhomes app set to English as well as Vietnamese. The English labels and
  calendar day labels are built in; the language is found on the app's first screen and
  logged ("App language: English"), with no new setting and no extra device command.
  `[labels]` in the config stays the Vietnamese set.

## [0.8.3] - 2026-10-20

### Fixed
- "Xác nhận" is tapped again every 3 s while the confirmation page still shows it enabled
  with no ticket or notice, never while the next screen is built. Under load on 2026-10-19
  the app ignored it in 2 of 26 rounds: the page stayed for 30 s with no ticket, and a tap
  by hand then booked. A notice after a second tap reports the outcome as unknown, since the
  first tap may have booked.

## [0.8.2] - 2026-10-19

### Changed
- Every screen is awaited up to `timeout`, now 30 s by default (was 10 s, and five taps of
  2 s for screen changes); a screen that shows sooner is acted on at once. A tap is repeated
  every 2 s while its element is still shown, never while the app loads the next screen. On
  2026-10-19 the ticket came more than 10 s after "Xác nhận": the round was booked but
  reported "Outcome unknown". An existing `config.toml` with `timeout = 10` needs 30.

## [0.8.1] - 2026-10-19

### Changed
- Branches: `develop` is the development line and `main` holds releases only, each commit
  on it tagged; work branches are cut from `develop` and merged back into it, and a release
  is a pull request from `develop` into `main`. The `stable` branch is gone (CONTRIBUTING).
  CI also runs on pushes to `develop`, and Dependabot opens its pull requests there.

### Fixed
- The first tap goes by NTP time carried forward on a counter that Windows does not set,
  checked again at the warm-up, and comes 0.1 s after the start: on 2026-10-19 Windows set
  the PC clock after the run's NTP check, so the tap came up to 0.76 s early and the app
  answered with its closed-hours notice.
- A clock check keeps the quickest of four answers from the time server, and the DNS lookup
  is no longer timed with the exchange: an answer is off by half its round trip, and a
  check that took 0.57 s read the PC clock 0.531 s fast where quick ones read 0.413 s.
- A notice in place of the calendar after the utility tap, such as "chỉ nhận đăng ký Sân
  Tennis từ 06:00", is closed with Back and the utility tapped again (about 0.2 s a try)
  until `open_retry_seconds`; the round waited 10 s for the calendar and failed.
- The slot is tapped once "Tiếp tục" shows enabled (read again for up to 2 s), and the
  button is looked for in a fresh read: on 2026-10-19 it was still disabled when the slot
  list showed, and the round failed with "Button not found".

## [0.8.0] - 2026-10-18

### Added
- The driver: the project's own APK (`android/`), run in MuMu as an instrumentation with
  `am instrument`, which gets UiAutomation as uiautomator2 does; it is not an accessibility
  service, and the app books with it running (2026-10-18). It reads the screen in about
  13 ms instead of 100 ms and clicks elements by their label in the tree of the moment,
  with no coordinates, so a list that moves while it loads cannot send a click to another
  court. A run installs it when missing or different (the APK ships in the package, built
  by `tools/build_driver.py`), starts it, and stops it at the end; it falls back to
  uiautomator2 when the driver does not start. `--driver instrumentation|uiautomator2`
  asks for one. First real booking: rounds of 4.8 s and 3.9 s against 7.0 s and 4.9 s with
  uiautomator2 the same evening.

### Changed
- "Tiếp tục" comes at least 0.1 s after the slot tap and "Xác nhận" at least 0.2 s after
  the consent tick: sooner, the app books the slot selected before or ignores the
  confirmation (seen with fast reads, 2026-10-18).

## [0.7.1] - 2026-10-18

### Changed
- An on-device AccessibilityService agent was tried and dropped: the Vinhomes app refuses
  to book while an accessibility service is enabled (field notes, "Accessibility agent").

### Fixed
- A court tap that the moving court list sends to another court no longer books that court
  (S9 instead of S6 on 2026-10-13 and 17). The booking details page names the court it
  opened: another court is left with Back and the court tapped again where the list shows
  it then (about 1 s more, only then). A list that moved under a tap that opened nothing,
  such as one landing on a full court, gets the tap again after 0.6 s instead of 2 s.

## [0.7.0] - 2026-10-16

### Changed
- Roadmap: packaging the desktop app (Tauri, PyInstaller, installer) is now the last step
  before 1.0.0, after the speed work, and gets its version number when it starts; it was
  planned as 0.7.0.
- README rewritten for a first visit: what the project does and for whom, highlights by
  outcome, a quick start in five steps (install, configure, device setup, dry run,
  schedule), the web UI, the command line, and a real 06:00 log; the internal details moved
  out to the docs it links. CONTRIBUTING asks for a real booking, not a dry run, after a
  booking flow change.
- Taps are a touch down and up instead of uiautomator2's `click`, which holds the touch
  about 100 ms: a tap takes 83-91 ms instead of 151-165 ms on MuMu, about 0.5-0.7 s less a
  round (measured 2026-10-16).

### Added
- A real run closes MuMu once its rounds are done (`MuMuManager control shutdown`); the next
  run starts it again. MuMu stays open after a dry run, Ctrl+C, an error before the rounds
  (such as a logged-out app) or a frozen MuMu. A failure to close it is only a warning. The
  welcome screen says so.
- Screenshots of the web UI in the README (the Overview during a dry run, History,
  Settings › Booking), with made-up data, in `docs/img/`. The rule against committing
  screenshots now covers screenshots of the Vinhomes app and of real data.

## [0.6.3] - 2026-10-16

### Changed
- The menu has five items: Activity (Nhật ký) is now the second tab of History (Lịch sử),
  next to the real bookings, as Settings holds its two tabs. The tabs have their own
  addresses (`/history/bookings`, `/history/activity`); `/history` and the old `/activity`
  lead to them, keeping the month or the run asked for. The Guide describes both tabs
  under History.
- The History tab shows the bookings of the newest ten days of play in the month picked,
  and ten days more with "Xem thêm"; the month is still read in one request, so showing
  more asks the backend nothing.
- The Activity tab lists the runs of the newest ten days (it was the last 30 runs, and
  older ones could not be opened); "Xem thêm" reads the ten days before, one request each
  (`GET /api/runs?days=10`).

### Added
- `GET /api/runs` takes `days` (1-60): every run of the newest days that have runs, by
  the day a run started, after the other filters; with `before` it pages back by days.

## [0.6.2] - 2026-10-16

### Changed
- Branches: every branch is cut from `main` and merged back into it; `main` is the
  development line and the new `stable` branch points at the latest release. Versions no
  longer get a `release/X.Y.Z` branch (CONTRIBUTING.md).
- A round is booked only once the ticket's title shows after "Xác nhận"; frames without
  the ticket or a notice are read again. The `slot_booked` event no longer has `ticket`
  (always true now) and the "No ticket after confirming" warning is gone.
- Going back to the utilities list (or home) presses the next Back as soon as the screen
  before shows, instead of waiting 2 s on every screen on the way. After a refusal at
  "Xác nhận" (six Backs) this took 11 s on 2026-10-14 at 06:00; each screen shows
  0.13-0.24 s after Back.
- The clock check asks the configured `ntp_server` twice, then time.google.com,
  time.windows.com and pool.ntp.org in turn, with a 1 s timeout, and logs which one
  answered; only when none does is the PC clock used, with a warning (time.google.com
  timed out once on 2026-10-15). A reply that does not carry the time (not from a server,
  or stratum 0) is no longer taken as an offset. No new setting.

### Fixed
- A round could be reported booked when the screen was read in the moment without labels
  that follows "Xác nhận", although the app then refused the booking (seen 2026-10-15 with
  the slot taken by another account). The round now waits for the ticket or the notice.
- Neither the ticket nor a notice within `timeout` (10 s) fails the round as "Outcome
  unknown ... check the app" (in the UI: "Không rõ đã đặt được chưa, xem app Vinhomes").

## [0.6.1] - 2026-10-15

### Added
- Each round reads the date, slot and court on the confirmation page, from the screen it
  has already read (still 16 commands per round), and logs them; a difference from the
  target is a warning and the round still confirms. The first read after "Xác nhận" also
  tells whether the ticket title and status show; a missing title is a warning only. The
  `slot_booked` event keeps them as `shown_date`, `shown_slot`, `shown_court`, `ticket`
  and `ticket_status`.
- Five app labels for this: `booked_time`, `booked_place`, `ticket`, `processing`,
  `registered`.
- A time limit of 60 s on the connection and every device command (`watchdog.py`). A frozen
  emulator fails the round, ends the run with "MuMu did not answer ...", is recorded in the
  history, releases the run lock and exits with code 3, instead of hanging until Task
  Scheduler ends it an hour later.

### Changed
- Saving the settings writes only the labels that differ from the defaults, so a runner of
  an older version never meets a label it does not know.
- ruff 0.17.0, also in pre-commit.

### Fixed
- Welcome step 2: the title sat 40 px above its lead line; it is now as close as on step 4.

## [0.6.0] - 2026-10-15

### Added
- The `ui/` project for the app's screens: React, TypeScript (strict) and Vite, built with
  `npm run build` and served for development with `npm run dev`.
- `npm run lint` checks the UI code with ESLint (type-aware TypeScript rules, React hooks
  rules); `npm run format` and `npm run format:check` format it with Prettier.
- `npm test` runs the UI tests with Vitest and Testing Library in a jsdom page;
  `npm run typecheck` checks the types without building.
- CI type-checks, lints, tests and builds the UI in its own job; Dependabot updates the
  UI's npm packages monthly.
- The UI ships its fonts (Bricolage Grotesque, IBM Plex Mono, with Vietnamese) instead of
  loading them from the internet, so it works offline.
- Design tokens of the "Vé giấy" design (colors, type, spacing, shapes) and base page
  styles with a visible keyboard focus ring and reduced motion when Windows asks for it.
  A test holds every text color pair to WCAG AA contrast; the "failed" color is a little
  darker than in the mockups to pass it.
- Every screen has its own address (`/`, `/schedule`, `/history`, `/activity`,
  `/settings/booking`, `/settings/device`, `/guide`, `/welcome`) and names the window; an
  unknown address or a screen that fails shows a page with a way back.
- The page shell of the mockups: the "court booker." name over an ink rule, the navigation
  with the current screen as a filled ink tab (hidden on the welcome screen), one centred
  column that narrows with the window, and a skip link for keyboard users.
- Vietnamese and English: a VI/EN switch in the header changes every text, the window title
  and the page language at once, and the choice is remembered on this machine. Vietnamese
  is the default. Both language files must hold the same keys, and a mistyped key fails
  the type check.
- `tools/export_openapi.py` writes the backend's OpenAPI schema to `ui/openapi.json`, the
  source of the UI's types; the backend tests fail while it is out of date.
- `npm run api:types` generates the UI's TypeScript types from `ui/openapi.json`; CI fails
  while they are out of date.
- A typed API client with one function per backend endpoint. Every failure becomes an
  error with a stable code and a message in Vietnamese or English, also when the
  backend is not running. In development Vite forwards `/api` to `court-booker serve`.
- The screens share backend data through a TanStack Query cache: one hook per kind of
  data and per action. Reads retry only while the backend is out of reach; actions
  never repeat on their own and refresh the data they change.
- The UI follows the live feed: one connection for the whole app brings each new step as
  runs write it and refreshes the data it changes. After a drop, or a socket that never
  opens, it reconnects and resumes after the last step seen, so no step is lost or
  repeated (checked with the backend stopped and restarted).
- Dates, times, durations, slots and courts are formatted per language ("Thứ Tư 14/10",
  "Wed 14 Oct", "7,0 giây", "18:00–19:00", "S6"). The backend's local times are read as
  written, never shifted by a time zone, and a value that cannot be read is shown as it is.
- Shared building blocks of the paper design for the screens: buttons, an on/off switch
  that writes out its state, pill filters, paper cards, a ticket with a torn-off stub, the
  "ĐÃ ĐẶT" stamp, a dotted ledger table that scrolls when narrow, small capital labels, the
  page header, and loading, error (with "Thử lại") and empty states.
- Every step of a run or of the app has plain words in Vietnamese and English ("Đặt được
  15:00–16:00", "Chạy thử tới bước xác nhận: 10:00–11:00"), with a ✓/✕ tone, the time a
  slot took and the engine's own reason kept for the technical details.
- The Activity screen: the 30 newest runs with when, how and a ✓/✕ mark; the run shown
  (`?run=`, else the newest) with its stamp, every step in plain words, and its technical
  log, closed until asked for.
- The History screen: the real bookings of a month as tickets with their slots, court and
  stamp, a month picker kept in the address, and the slots booked that month (helps with
  the quota of 8 per month). Runs from the API carry their slots; `GET /api/runs` filters
  real bookings or dry runs (`dry_run`), and `GET /api/runs/months` lists the months.
- The Overview: one status line on whether the next start is ready or what to do first
  (set up the device, turn the schedule on), the next booking as a ticket (start time,
  wake time, play date, court, slots), and the last real booking with one card per slot
  and the reason a slot failed in a few words ("Hết chỗ", "Sân S6 đã kín").
- While a booking or a dry run goes on, the Overview shows it as it goes: a banner, the slot
  being booked, every step with the newest marked, the slots still to come and the
  progress, from the live feed alone. It leaves this view once the run gives the emulator
  back.
- Settings > Booking: the resident picks the slots (13 toggles, numbered in the order they
  are booked), the court (S6, S8, S9, S10) and the day (today, tomorrow or the day after),
  then saves or cancels. Only these three change: the rest of `config.toml` goes back to the
  backend as it was. A slot or court set by hand outside the lists is still shown. The two
  settings tabs are links, so each keeps its address.
- Settings > Device setup: the three steps only the resident can do (install MuMu, install
  the Vinhomes app, log in), each marked done, to do or not sure with what to do next in
  plain words, and "Kiểm tra lại". The login comes from the runs: a run the app did not let
  in ("check that it is logged in", now also worded on the Overview) asks to log in again.
  Auto setup shows each item it takes care of and asks before restarting an open MuMu.
  The checks ask MuMu and adb, so they wait while a run holds the lock.
- The Schedule screen: step 1 starts a dry run and says how the last one went (passed, or
  why not in a few words); while a run goes on its button is off and the line points to
  the Overview. Step 2 switches the daily booking on (once a dry run has passed) or off,
  with the wake and start times, the next booking and its play date, and the three habits
  the PC needs (sleep, stay signed in, plugged in).
- The Guide screen: four steps to get started, each a link to the screen where it is done;
  what each screen of the menu is for; and answers to the usual problems (no run this
  morning, "Hết chỗ", the monthly quota, a logged-out app, device setup not done), opened
  one at a time. It quotes the other screens' labels from their own messages and sends no
  request.
- The Welcome screen: an app not used yet (no dry run passed, schedule off, nothing
  running) opens on it instead of the Overview, once per opening. Four steps in a bar of
  links: what happens every morning with this PC's wake and start times and what to
  prepare; then the device setup, the slots and the schedule, the same screens as in
  Settings and Schedule. Any step can be opened; "Để sau" leads back to the Overview, and
  slots chosen but not saved hold "Tiếp" back until saved or cancelled.

### Changed
- The OpenAPI schema describes every error response as a `Problem` (also 422, which it
  listed as FastAPI's own validation error) and names the `/api/status` model `Overview`.
- The UI keeps a read fresh for 30 seconds, so returning to the window no longer reads
  everything again; the live feed still refreshes what each step changes at once.
- The OpenAPI schema lists every step kind (`EventKind`) and category, so a step the UI
  has no words for fails its type check.
- While a run goes on, the UI asks the backend nothing per step: steps come from the live
  feed, and only a run's start, the end of a slot and the run's end refresh the data. A
  window left open at 06:00 no longer starts `schtasks` and rereads the run at every step.

### Fixed
- After a dry run passed, the schedule switch stayed locked for up to 30 seconds: the end
  of a run now refreshes the schedule too.

## [0.5.3] - 2026-10-14

### Changed
- A timed run waits on the app's home screen instead of the utilities list, and opens the
  list `warm_up_seconds` before the start time (new setting, default 60 s), so the app has
  just loaded it when the booking starts. If the list does not open then, it is tried again
  two seconds before the start.

## [0.5.2] - 2026-10-14

### Added
- The debug log lists every new screen a run reads, as one entry each and without extra
  device commands, and every tap (with the element's label and position), Back press and
  swipe. Any failure can then be followed screen by screen; a one-slot run writes about
  400 log lines.

### Changed
- The screen after a confirmation is part of that screen log instead of its own entry.

## [0.5.1] - 2026-10-14

### Fixed
- A booking the app refused right after "Xác nhận" was reported as booked: the notice
  dialog (for example a slot someone else took a moment earlier) hides the confirmation
  page just as the ticket does. Such a round now fails with the app's message, which also
  reaches the history. Seen on 2026-10-14, when 18:00 - 19:00 was logged as booked but was
  not.

### Added
- The debug log lists the screen shown after each confirmation, and warns about any notice
  closed on the way back to the utilities list.
- Config label `notice` ("Thông báo"), the title of the app's message dialogs.

## [0.5.0] - 2026-10-13

### Added
- `tools/setup_runner.py` sets up the runner folder: a git worktree at a release tag with its
  own virtual environment, which the daily scheduled task runs, so work in progress never
  books. Configuration and logs stay in the development folder.
- The debug log names the Python and the code folder each run uses.
- Run events: besides its log lines, the engine reports each step as an event with fixed
  fields (run started with its trigger, device and app ready, waiting, each slot's steps and
  result, run finished with its status). For now they appear in the debug log; they are the
  base for the history database and the live view of the app.
- The app's data folder, `%LOCALAPPDATA%\CourtBooker` (or `COURT_BOOKER_HOME`), for its
  config, history database, logs and run lock.
- The config can be saved: it is checked first (slot format, court, day, wake time before
  start time, timeouts) and written safely, so a bad edit never reaches the file a run
  reads. A default config is created when none exists. New dependency: `tomli-w`.
- History database: every run (scheduled, dry run or manual) is recorded in `booker.db` in
  the data folder: the run with its trigger, play date, court and status, the result of each
  slot, every step, and the technical log lines. A database error only turns history off
  for that run; the booking goes on. Writing takes about 0.13 ms per row.
- The booking started event names the court.
- Run lock: only one run drives the emulator at a time. A second dry run or manual run is
  refused with exit code 5. The scheduled run waits for another run and, if it still holds
  the lock 2 minutes before the start time, stops it and goes on. A lock left by a run that
  is gone is removed, and that run is marked as interrupted in the history.
- No dry run may start from the wake time to 5 minutes after the start time (exit code 2).
- `court-booker setup` checks the PC and the emulator: MuMu installed, its screen at
  540x1600 and 220 DPI, wake timers allowed plugged in and on battery, the Vinhomes app
  installed. `setup --auto` fixes what it can (saves the MuMu path, sets the screen,
  restarting a running MuMu only with `--restart-mumu`, allows wake timers) and records each
  item in the history. It takes the run lock and does not start around the scheduled run.
- Each run turns off Android animations before opening the app.
- The desktop app's backend: `court-booker serve` runs a FastAPI app on 127.0.0.1 (port
  8765) with a health route, its OpenAPI schema at `/api/openapi.json` and engine errors
  answered as JSON with a stable code. It needs the new `app` extra
  (`pip install -e ".[app]"`); scheduled runs do not load it.
- Backend history routes, read-only: `GET /api/runs` (newest first, filters by play month
  and trigger, paging), `GET /api/runs/{id}` (slots, steps and log lines) and
  `GET /api/events` (the activity log by category).
- Backend settings routes: `GET /api/settings` and `PUT /api/settings`. Saving checks
  every value first and lists each problem; the Telegram keys are neither shown nor
  changed; a save is recorded in the activity log. Invalid requests answer with the list
  of invalid values.
- Backend setup routes: `GET /api/setup` (the device checks) and `POST /api/setup/auto`
  (auto setup, with the same lock, quiet time and activity log as `setup --auto`).
- Backend schedule routes: `GET /api/schedule` (on or off, the next booking and its play
  date) and `PUT /api/schedule`, which switches the daily task on only once a dry run has
  passed, and records each switch in the activity log.
- `POST /api/runs/dry-run` starts a dry run of the saved settings in its own process, as
  the scheduled task does; it is refused around the scheduled run and while another run
  (or the dry run started just before) is going.
- `GET /api/status`: the Overview in one call (the run going on, the schedule and next
  booking, the last run, the last auto setup).
- `WS /api/live`: the live feed pushes each new step of a run or of the app as it is
  written; a client can resume after the last step it saw. New dependency in the `app`
  extra: `websockets`.

### Fixed
- `tools/inspect_screen.py` connects to MuMu 12 instance 0 (`127.0.0.1:16384`) by default
  instead of the MuMu 6 port.

## [0.4.0] - 2026-10-12

### Added
- When a round or the preparation fails, the debug log lists every labelled or clickable
  element of the last screen read, with its bounds, so a failure seen once at 06:00 can be
  fixed from the log alone.
- While the target date is missing from the calendar, the debug log shows the first day
  listed, which tells whether the month switch went the right way.

## [0.3.0] - 2026-10-09

### Changed
- Each screen is read with one hierarchy dump; waiting for a screen and locating its
  elements is the same read, and taps use the coordinates from it. A round now costs about
  16 device commands instead of about 50; a timed dry run reached the accepted terms in
  5.9 s instead of 8.7 s.
- The utilities list is read again two seconds before the start time, so the first
  command at the start time is the tap on the utility.
- Waits poll from the client every 20 ms; no device-side waits or fixed sleeps.
- A slot is scrolled to only when it is not shown; the recommended MuMu resolution of
  540x1600 shows the whole slot list.

### Added
- A court labelled as fully booked fails the round with a clear message.
- The debug log counts device commands per round.

### Fixed
- The screen size is read from the hierarchy dump; `window_size()` reported (960, 540)
  when MuMu ran a tablet resolution, which made scrolling use a 540 px tall screen.

## [0.2.0] - 2026-10-08

### Changed
- Project text, logs and errors are now in English.
- Logging uses the standard `logging` module; added `--verbose`.
- Errors are raised as `BookingError` subclasses.
- Config label `full` renamed to `fully_booked`.
- Default `device` is now `"auto"`.
- The summary is logged instead of printed, so it also reaches the log file.

### Added
- Unattended booking: `court-booker schedule install` registers a daily Windows scheduled
  task (default 05:45) that wakes the PC and runs `court-booker --scheduled`.
- Emulator start: MuMu is launched through `MuMuManager.exe` when Android is not running.
- ADB auto-connect: adb is found on `adb_path`, `PATH` or in the MuMu folder, a running server
  is reused, and the emulator's own serial is connected; no manual `adb connect`.
- App preparation: the app is restarted (`restart_app`) and the run waits on the utilities
  list; a logged-out app fails early with exit code 4.
- Timed start: `--at HH:MM[:SS]` and `--scheduled` (`start_at`, default 06:00) wait for the
  exact time, corrected against an NTP server, and keep Windows awake during the run.
- Opening retry: the calendar is reloaded for up to `open_retry_seconds` while the new date
  or slot is not listed yet.
- Daily log file in `logs/`; optional Telegram summary (`telegram_token`, `telegram_chat_id`).
- Exit codes: 1 round failed, 2 bad arguments or config, 3 emulator or ADB error, 4 app not
  ready, 130 interrupted (finished rounds are still summarized).
- Pre-commit hooks, EditorConfig, Dependabot, issue and pull request templates,
  contribution guide; CI runs lint and format checks separately from tests.

## [0.1.0] - 2026-10-02

First release.

### Added
- Label-based UI automation of the tennis-court booking flow: every button is located
  at runtime by its accessibility label, with no hard-coded coordinates.
- Consent checkbox located as the small clickable node beside and level with its caption.
- Lag-tolerant navigation: tap as soon as a button appears, retry if the next screen
  does not show.
- Scroll-into-view for time slots below the fold; a slot is tapped only when fully
  visible and not covered by the sticky bottom button.
- Multiple booking rounds; each round after the first starts from the utilities list.
- Success verified by leaving the confirmation screen.
- Step logger with millisecond timing.
- `config.toml` for all settings and UI labels; command-line overrides.
- `tools/inspect_screen.py` to dump and inspect the UI tree.
- Unit tests with a fake device and GitHub Actions CI.
