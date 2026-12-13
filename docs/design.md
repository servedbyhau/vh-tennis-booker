# Design

How the app's screens look, read and behave: the "Vé giấy" (paper ticket) design. Read this
before changing anything in `ui/`. Where the code lives and what each page does is in
[architecture.md](architecture.md#ui-ui); this page holds the rules every screen follows.

## Who it is for

Someone who wants a court booked at 06:00 every morning without getting up for it. They may
never have heard of MuMu Player, ADB or Task Scheduler, and they open the app a few times a
week, mostly to see whether tomorrow's booking is ready and what this morning's run got.

So the screens:

- answer first "will the 06:00 run work tomorrow, and if not, what do I fix", in words, with
  the fix one press away;
- put what is done often (a look at today, a change of court or slot) ahead of what is done
  once (setting up MuMu, linking Discord);
- offer ready-made choices instead of fields to type in, and never slow the booking: a run
  sends no request per step to the UI.

## Principles

The ten usability heuristics of Nielsen, as they apply here:

| Heuristic                       | Here                                                                                                            |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Visibility of system status     | One place says whether the 06:00 run is ready; a run going on shows live.                                       |
| Match with the real world       | The words of the Vinhomes app and of a tennis club, not of the code ([glossary](#glossary)).                    |
| User control and freedom        | What cannot be undone (book now, cancel a ticket, remove) asks first; a form can always be left without saving. |
| Consistency and standards       | One component per job ([components](#components)), one way to write a date, one word per thing.                 |
| Error prevention                | Clashes (two machines on one court and slot) show on the slot itself, before 06:00.                             |
| Recognition rather than recall  | Choices are listed; the machine an action works on is named on it.                                              |
| Flexibility and efficiency      | Everything works from the keyboard; lists filter as you type.                                                   |
| Aesthetic and minimalist design | A screen shows what its job needs; the rest is a press away.                                                    |
| Recover from errors             | An error says what happened and what to do, with the button that does it.                                       |
| Help and documentation          | Each project word is explained where it first shows ([glossary](#glossary)).                                    |

Accessibility follows WCAG 2.2 AA: text contrast 4.5:1, marks and edges 3:1, nothing
clickable under 24 by 24 px (most are 44 px high), a visible focus ring on every control, every
page usable with the keyboard alone, and axe reports no error.

## Tokens

`ui/src/styles/tokens.css` holds every value a style uses, in three tiers:

1. **Palette and scales** (`--palette-*`, `--size-*`): the raw values, named by what they are:
   paper, ink, the stamp's blue, red, green, amber, sand. Only this tier holds hex colours and
   pixel sizes of type.
2. **Meaning** (`--color-*`, `--text-*`, `--space-*`, `--radius-*`): what a value is for, such
   as `--color-muted` (secondary text) or `--color-danger-bg`. Always set from tier 1. Pages and
   components use this tier.
3. **Component** (`--button-*`, `--choice-*`, `--switch-*`, `--dialog-*`, `--badge-*`): one
   component's own values, set from tier 2. Only that component reads them.

`tokens.test.ts` checks that tiers 2 and 3 hold no hex colour, that tier 3 never reads the
palette, that there are seven type sizes, and the contrast of every pair below.

CSS Modules beside each component take every value from the tokens; a raw colour or size in a
module is a bug.

## Type

Two families, both shipped with the app (it works offline):

- **Bricolage Grotesque** for all text: headings, sentences, labels, buttons.
- **IBM Plex Mono** for times, codes and numbers only ("06:00", "18:00–19:00", a ticket code,
  a phone number). Never for a sentence, even a short one such as "0/5 bước xong".

Seven sizes, no other:

| Token            | Size  | For                                             |
| ---------------- | ----- | ----------------------------------------------- |
| `--text-xs`      | 12 px | Labels above a value, captions, the small stamp |
| `--text-sm`      | 14 px | Secondary text, rows of a list, times in a row  |
| `--text-md`      | 16 px | Body text and controls                          |
| `--text-lg`      | 18 px | The title of a card or a dialog                 |
| `--text-xl`      | 22 px | The title of a page                             |
| `--text-2xl`     | 28 px | The one summary a page is about                 |
| `--text-display` | 64 px | The slot on the ticket being booked             |

Labels and stamps are in sentence case ("Ngày chơi", "Đã đặt 2/2"), never in spaced capitals:
capitals spaced apart hide Vietnamese accents. Numbers that line up in a column use
`font-variant-numeric: tabular-nums`.

## Colour

Paper and ink carry the page: `--color-ground` under the cards, `--color-paper` for cards and
tickets, `--color-field` for inputs, `--color-ink` for text and the main action,
`--color-muted` for secondary text. The stamp's blue (`--color-stamp`) marks links and the
focus ring; the sand yellow (`--color-highlight`) marks the 06:00 moment and the order of the
slots, never a status.

A status has one of five meanings, each with a text colour (also its icon's), a background and
an edge:

| Meaning | Tokens              | Icon         | Used for                                                        |
| ------- | ------------------- | ------------ | --------------------------------------------------------------- |
| Success | `--color-success-*` | check        | Booked 2/2, a ticket registered, a machine ready                |
| Warning | `--color-warning-*` | alert circle | Booked 1/2, a run stopped, a ticket not used, quota running out |
| Danger  | `--color-danger-*`  | x circle     | Nothing booked, a step that blocks the 06:00 run, a removal     |
| Info    | `--color-info-*`    | i            | A run or a ticket being processed, something to know            |
| Neutral | `--color-neutral-*` | minus        | A ticket cancelled or used, a dry run that passed               |

Rules:

- Colour never carries a status alone: the icon and the words go with it (WCAG 1.4.1).
- A status's text and icon reach 4.5:1 on its own background and on the paper and the ground;
  its edge reaches 3:1 on the paper.
- `TONE_ICONS` (`components/toneIcons.ts`) gives each meaning its icon; `StatusTone`
  (`components/tone.ts`) names them in code.
- `--color-failed` is deprecated: one colour stood for six meanings. Pages move to the five
  meanings as they are reworked.

## Dates and times

Every date goes through `formatDate` in `ui/src/format.ts` (`useFormat().date`), in one of
two lengths:

| Length           | Vietnamese         | English          | Where                       |
| ---------------- | ------------------ | ---------------- | --------------------------- |
| `short`          | T4 14/10, CN 18/10 | Wed 14 Oct       | A list, a row, a table cell |
| `long` (default) | Thứ Tư 14/10       | Wednesday 14 Oct | A heading, a sentence       |

Times use 24 hours in both languages, as the Vinhomes app does: "06:00", "06:00:06" to the
second for what a run did. A slot is written with an en dash: "18:00–19:00".

## Writing

- Plain words a newcomer knows; a project word is one of the [glossary](#glossary) and is
  explained where it first shows on a screen.
- Say what happened, then what to do: "Máy 2 chưa có tài khoản · Chọn tài khoản".
- A button says what it does, with a verb: "Lưu", "Hủy vé", "Đọc lại hạn mức". An action that
  works on one machine names it: "Chạy thử trên Máy 2".
- One word per thing. Vietnamese spelling follows the new accent placement: **hủy**, **xóa** (not huỷ,
  xoá).
- Leaving without doing is never "Hủy", which cancels a ticket for real:
  - a form left without saving: **Không lưu** (Discard);
  - a question answered no: **Thôi** (Not now), or what is kept: **Giữ lại** (Keep);
  - a dialog that only shows something: **Đóng** (Close).
- Numbers are digits; counts say what they count ("2 vé", "0/5 bước").
- No exclamation marks, no "Lỗi!" alone: an error says what failed and why.

## Glossary

The words of the screens, in both languages. App labels quoted from the Vinhomes app stay in
its language.

| Tiếng Việt | English       | Meaning                                                                                                                                        |
| ---------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Máy        | Machine       | One MuMu Player instance on this PC with the Vinhomes app logged in to one account. Each machine books on its own; "Máy 1" is MuMu instance 0. |
| Lượt chạy  | Run           | One start of the booker on one machine: getting ready, then the rounds. The 06:00 run is the one the daily task starts.                        |
| Khung giờ  | Slot          | One hour of a court, such as 18:00–19:00. A machine books up to two, in the order chosen ("thứ tự 1, 2").                                      |
| Sân        | Court         | One court of a sport in a venue, such as "Tennis S6".                                                                                          |
| Phân khu   | Subdivision   | The part of Vinhomes an account belongs to; it decides the venues and courts the account sees.                                                 |
| Tài khoản  | Account       | A Vinhomes Resident login: a phone number and its password, saved in Windows.                                                                  |
| Khách      | Customer      | Someone whose accounts the app books with; a customer may have several accounts.                                                               |
| Vé         | Ticket        | A booking the Vinhomes app confirmed, with its code and picture.                                                                               |
| Hạn mức    | Quota         | How many tickets an account may still book: 2 a day and 8 a month for each sport.                                                              |
| Tự đặt     | Auto-book     | The daily task that starts the 06:00 run, switched on or off.                                                                                  |
| Chạy thử   | Dry run       | A run that goes through every step but stops before "Xác nhận": it books nothing and checks the machine is ready.                              |
| Đặt ngay   | Book now      | A real run started by hand, after a question.                                                                                                  |
| Hủy vé     | Cancel ticket | Cancel a ticket in the Vinhomes app, which gives its quota back.                                                                               |
| Xóa        | Remove        | Take something off this app's lists; nothing changes in the Vinhomes app.                                                                      |
| Thiết lập  | Setup         | The one-time steps that get this PC ready: MuMu Player, the machines, the Vinhomes app, the notifications.                                     |
