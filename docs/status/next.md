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

### 1. `fix/quota-read-scroll`: done (2026-12-03)

The read compares and reads every card, clickable or not, while the list moves after a
swipe. Real check at 00:36 on 2026-12-03: MuMu 1 counted 6/8 for December (the list had
stopped before each read that time; the mid-swipe case is covered by a test from the log).

### 2. `fix/login-expired-notice` (#371): code done, real check left

The notice that the old session expired comes about 2 s after the login screen, so it may come
over the login just sent (21:05 on 2026-12-01 and 12-02, MuMu 2); the login took it as a
refusal. It is now closed with Back and the login typed in once more (matched in Vietnamese
only: its English text is not seen); any other notice still stops at once. The login of
2026-12-02 21:07 had gone through: MuMu 2 was still logged in at 00:42 on 2026-12-03, so
`quota --instance 2` then ran no login and did not check the fix.

Left: install the build of `fix/login-expired-notice` (it holds #369-#371; `nâng local`, see
progress.md; built in `dist\court-booker` at 00:44 on 2026-12-03, the install was left to the
user), then read the next 21:05 `-evening.log`: MuMu 1 counts what the app lists, MuMu 2
logs in again after the notice (`The notice that the session expired came after the login`)
and reads its quota. Then remove the issue from known issues.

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
