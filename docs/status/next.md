# Next task

The plan of the one task to do next; rewrite it when that task is done.

Last updated: 2026-11-29.

## Start of a session

1. Check the time. From 05:45 to 06:05 run nothing against MuMu.
2. Read [progress.md](progress.md) and this file.
3. Check the newest 06:00 log in `%LOCALAPPDATA%\CourtBooker\logs` for failed rounds or new
   situations.

## Watching: the clock sync at the opening

Settled on 2026-11-29 (field notes, "Dialogs" and "Emulator"): the app opens by Android's
clock, which MuMu takes from the PC clock only when it starts, and the PC clock drifted up to
0.25 s behind, costing 0.4-0.6 s on about half the mornings. One change at a time, as the user
chose: first the PC clock set to time.google.com just before the wake (`feat/time-sync`; on
this PC already by hand since 2026-11-29: a SYSTEM task `court-booker-timesync` at 05:44:00 and
05:44:30, which the app's switch replaces), the first tap kept at 06:00:00.100 NTP. Check the
next mornings' "Opening" lines: PC and Android near 0 (the Android read shows 10-60 ms ahead,
adb's lag), attempt 1 on every machine. Then Step A: tap once Android reads 06:00 (not before
06:00 NTP) with the read's lag corrected, and a wake time change moving the sync task.

## Next task: results and tickets on Zalo

Asked by the user on 2026-11-28, through their own Zalo Bot (the official way for one person:
Zalo OA and ZNS are for businesses, personal-account libraries risk a ban). First the user's own
chat (they forward to customers); sending straight to each customer, who writes to the bot
once, may follow. Built in #346 and #347; the link is a Setup step and the Settings only
switch sending (`feat/zalo-setup`). Not known from the docs, to try for
real: whether the bot may still write after a night or days without a message from the user
(error 422), and the free plan's monthly quota (3,000 messages and 50 people per bot by
third-party pages). Then a release with the Setup page (installed since #344).

Decided with the user on 2026-11-23: a run never changes the account by itself (a login just
before 06:00 could cost the booking, a customer's phone may be logged out, two accounts may share an
apartment's quota); with one left and two slots, the app books the first and refuses the second.
Sharing the bookings out over a customer's accounts belongs with the schedule.

Put off by the user: the days each machine books on (a schedule).

## After that

- Add each 06:00 run to [progress.md](progress.md). After a week without a failure (none since
  2026-11-20), remove the
  runner folder (`git worktree remove ..\runner`) and its sections in CONTRIBUTING and
  CLAUDE.md.
- Open question (field notes, "Promotion popup"): whether ticking "Không hiện lại" before the X
  keeps the popup away; two tries froze MuMu. Not needed by the run.
- Decided 2026-11-24: three machines, two cores and 2 GB each (the user's own and two for
  customers), as the app lets three through at once (known issues).
- Ruled out for now: code signing (SmartScreen's "Run anyway" stays). Waiting on something:
  another subdivision's survey needs access to one, and choosing days of the week is not
  decided.
