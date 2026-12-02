# Next task

The plan of the one task to do next; rewrite it when that task is done.

Last updated: 2026-12-03.

## Start of a session

1. Check the time. From 05:45 to 06:05 run nothing against MuMu.
2. Read [progress.md](progress.md) and this file.
3. Check the newest 06:00 log in `%LOCALAPPDATA%\CourtBooker\logs` for failed rounds or new
   situations, and the newest `-evening.log` (each machine `quota read`, none `not read`).

## Next task: two quota read bugs (agreed with the user on 2026-12-03)

Found by checking the evening reads of 2026-12-01 and 12-02 against the tickets the app listed
(known issues, severity 2). Two branches, one each, plan shown before the code.

### 1. `fix/quota-read-scroll`: a card read mid-swipe is lost

MuMu 1's read at 21:07 on 2026-12-02 counted 5 of 8 used in December; the cards it listed
make 6 (two played on 12-01, two on 12-02, two booked for 12-04; two cancelled for 12-03).
Ticket 2560312 (12-02 19:00, "Đã sử dụng") was never recorded.

Why, from the DEBUG screens of `court-booker-2026-12-02-mumu1.log` (21:07:54 to 21:07:58):
while the list still moves after a swipe, Flutter marks its cards not clickable.
`tickets.cards()` keeps only clickable nodes, so the two reads after the swipe held no card;
`quota.settled_page()` compares the places of those cards, found `[] == []` and took the
page as settled. `read_back()` saw nothing new, swiped again, and the next page started
below 2560312.

Fix: `settled_page` compares the places of every card node, clickable or not, and a page
is settled only once two reads agree on them; `read_back` reads the cards whether or not they
are clickable (the text is whole either way; clickable only matters for tapping a card for
its picture, which keeps `cards()` as it is). Test from the three screens of that log
(made-up codes are fine; no phone numbers or names). Check: `quota` on MuMu 1 counts 6 for
December. The picture taking (`cli.read_tickets`) uses `cards()` for taps; leave it.

### 2. `fix/login-expired-notice`: the stale "session expired" notice ends the login

MuMu 2's account is logged out every day between the 06:03 read and 21:05 (most likely its
owner logs in on a phone, which ends the MuMu session). The 05:46 login typed the saved login
and got in (2026-12-01, 12-02). At 21:05 both evenings, 0.6 s after "Đăng nhập", a "Thông
báo" dialog read "Phiên đăng nhập của bạn đã hết hạn. Vui lòng đăng nhập lại." with "Đóng"
and "Đặt lại"; the login code took it as the app refusing the password and the read ended
(exit 4, `quota_not_read`). Too fast to be the answer to the login: most likely the old
session's notice. If it showed at 05:46, machine 2 would lose the morning.

Fix: on that notice alone (its text in `app_language.py`, both languages; English text
unknown, find it or match the Vietnamese only and say so), tap "Đóng" and type the login once
more; any other notice (a wrong password) still stops at once, as the app locks an account
after 5 wrong passwords. It touches the login before 06:00: test it for real with
`python -m court_booker quota --config <data folder>\config.toml --instance 2 --verbose`
while MuMu 2 is logged out (it is every evening after the owner's phone login), outside 05:45
to 06:05; the real timed booking rule applies only if the booking flow itself changes.

Both: CHANGELOG (Fixed), field notes (the history page's cards while scrolling; the session
expired notice), known issues (remove once confirmed), tests. Then `nâng local` (build and
install, see progress.md) and watch the next 21:05 `-evening.log`.

## Watching: the clock at the opening

The PC clock is synced to time.google.com at 05:44 (#349). Opening lines 2026-12-01 to 12-02:
PC -0.04 to -0.05 s from NTP, Android -0.02 to -0.03 s, first tap 06:00:00.100 NTP (06:00:00.066
to .082 on Android), calendar on attempt 1 everywhere. Step A (tap once Android reads 06:00,
with the read's lag corrected) would win those 70-80 ms; decide after more mornings.

## After that

- Zalo: the user has not linked a real bot yet; untested: whether the bot may still write
  after days without a message from the user (error 422), and the free plan's quota.
- Release 1.3.0 (much merged since 1.2.0, progress.md); retake the README screenshots first.
- UI ideas from the audit, not approved: statistics grouping reasons, marking the app as seen,
  the Zalo step optional, History opening the newest run, the dry run's label.
- Put off by the user: the days each machine books on (a schedule); a run never changes the
  account by itself (decided 2026-11-23).
- Remove the runner folder (`git worktree remove ..\runner`) and its sections in CONTRIBUTING
  and CLAUDE.md (the user's OK for CLAUDE.md first).
