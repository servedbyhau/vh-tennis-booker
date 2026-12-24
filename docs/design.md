# Design

How the app's screens look, read and behave: a plain, professional look (white cards on a light
grey ground, Inter, status in green, amber and red). Read this before changing anything in
`ui/`. Where the code lives and what each page does is in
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
| Error prevention                | What would stop the 06:00 run shows before it; how slots are spread is the user's to arrange.                   |
| Recognition rather than recall  | Choices are listed; the machine an action works on is named on it.                                              |
| Flexibility and efficiency      | Everything works from the keyboard; lists filter as you type.                                                   |
| Aesthetic and minimalist design | A screen shows what its job needs; the rest is a press away.                                                    |
| Recover from errors             | An error says what happened and what to do, with the button that does it.                                       |
| Help and documentation          | Each project word is explained where it first shows ([glossary](#glossary)).                                    |

Accessibility follows WCAG 2.2 AA: text contrast 4.5:1, marks and edges 3:1, nothing
clickable under 24 by 24 px (most are 44 px high), a visible focus ring on every control, every
page usable with the keyboard alone, and axe reports no error.

## Tokens

`ui/src/styles/tokens.css` holds every value a style uses, in two tiers:

1. **Palette and scales** (`--palette-*`, `--size-*`): the raw values, named by what they are:
   the neutral greys (zinc), blue and the three status hues of Tailwind's palette. Only this
   tier holds hex colours and pixel sizes of type.
2. **Meaning** (`--color-*`, `--text-*`, `--space-*`, `--radius-*`): what a value is for, such
   as `--color-muted` (secondary text) or `--color-danger-bg`. Always set from tier 1. Pages and
   components use this tier.

A component's own look is a set of variants of those classes, not a third tier of variables.
`tokens.test.ts` checks that tier 2 holds no hex colour, that there are seven type sizes, the
contrast of every pair below, and that no component or page names a palette colour or a raw
one in its classes.

Tiers 1 and 2 are [Tailwind CSS](https://tailwindcss.com/)'s theme (`@theme`, in
`styles/index.css` with Tailwind's utilities; its own colours are dropped), so a class can only
name a meaning: `text-muted`, `bg-danger-bg`, `border-hairline`, `rounded-card`, `text-sm`. A
component takes its classes from `class-variance-authority` variants and joins them with
`cn()` (`clsx` + `tailwind-merge`), and a component states its variant as `data-variant`,
`data-size` or `data-tone`, which tests read; the CSS Modules of the pages not yet moved read the same
tokens as `var(--color-ink)`. A raw colour or size in a class or a module is a bug.

## Type

One family, shipped with the app (it works offline): **Inter** (variable, with optical sizes),
for every word and number. Numbers are tabular everywhere (`font-variant-numeric:
tabular-nums` on the page), so times ("06:00", "18:00–19:00"), counts and codes line up in
columns without a second family.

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

White cards on a light grey ground carry the page: `--color-ground` under the cards,
`--color-paper` for cards, panels and the side bar, `--color-field` for inputs, `--color-ink`
for text, `--color-muted` for secondary text, `--color-hairline` for the edges of cards and the
rules between rows. Blue (`--color-stamp`) is the one colour of the brand: links, the focus
ring, the main action and the chosen choice; its light tint (`--color-highlight`) marks the
06:00 moment and the order of the slots, never a status.

A result has one of three colours, like a traffic light: green (done, ready), amber (needs a
look) and red (failed, blocks the 06:00 run). Grey is what no longer applies, and blue only
what is going on now. Each meaning has a text colour (also its icon's), a background and an
edge:

| Meaning | Tokens              | Icon         | Used for                                                        |
| ------- | ------------------- | ------------ | --------------------------------------------------------------- |
| Success | `--color-success-*` | check        | Booked 2/2, a ticket registered, a machine ready                |
| Warning | `--color-warning-*` | alert circle | Booked 1/2, a run stopped, a ticket not used, quota running out |
| Danger  | `--color-danger-*`  | x circle     | Nothing booked, a step that blocks the 06:00 run, a removal     |
| Info    | `--color-info-*`    | i            | A run going on now, a ticket being processed                    |
| Neutral | `--color-neutral-*` | minus        | A ticket cancelled or used, a dry run that passed               |

Rules:

- Colour never carries a status alone: the icon and the words go with it (WCAG 1.4.1).
- A status's text and icon reach 4.5:1 on its own background and on the paper and the ground;
  its edge reaches 3:1 on the paper.
- `TONE_ICONS` (`components/toneIcons.ts`) gives each meaning its icon; `StatusTone`
  (`components/tone.ts`) names them in code.
- No colour stands for more than one meaning: a failed slot is danger, an account running low
  is warning, a booked slot is success.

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

## Components

Every control is built on [React Aria Components](https://react-spectrum.adobe.com/react-aria/),
which gives each the keyboard, focus and screen reader behaviour of its kind; no page writes its
own focus trap, ARIA roles or key handling for these. They live in `ui/src/components/`, each
with its stories (`npm run storybook`, every state) and its tests, which run axe on it
(`src/test/axe.ts`).

| Need | Component | Not for |
|---|---|---|
| Do something | `Button`: `primary` for the one main action of a screen, `secondary` by default, `danger` for what cannot be undone, `quiet` beside the words it acts on; `small` inside a row | Going to another page (a link) |
| Do something, the icon says what | `IconButton`, its label in a tooltip that the keyboard opens too | An action a newcomer must find: give it words |
| A few more actions on a thing, besides those it shows | `Menu`: an `IconButton` of three dots opening a list, what cannot be undone last after a rule | The one main action, or one done often: a button of its own |
| Show one part of a screen at a time | `Tabs`, `TabList`, `Tab`, `TabPanel` | Pages (the navigation); filters |
| Choose one way to show the same thing | `SegmentedControl`: the language | Filtering a list |
| Filter a list | `FilterSelect`: the dropdown of Windows and the WAI-ARIA select, a button showing the choice in force, a press dropping down every choice with its count, the one in force ticked | Saving a setting; moving between parts of a screen (`Tabs`) |
| Choose the month a page shows | `MonthPicker`: the month between the arrows to the one before and after, from the first month kept to the next booking's, and back to this month | A day (a calendar) |
| Tick something in a form or a row | `Checkbox` (`isIndeterminate` for some of a group) | A setting that applies at once |
| Turn a setting on or off at once | `Switch`, its words beside it | A choice saved with a form's button |
| Show or edit something over the page | `Dialog`: head with title and close, body, foot with the actions | Something the page can show in place |
| Ask before what cannot be undone | `Dialog` with `role="alertdialog"`: no close button, a press beside it does nothing, the safe answer has `autoFocus` | Telling something (an `Alert`) |
| The state of a thing | `StatusBadge` | A result of a run or a ticket |
| The result of a run or a ticket | `Stamp`, a tinted label with an edge of its colour | The state of a machine |
| Something to act on | `Alert`: what happened, why, and the one button that fixes it | A result shown on arrival with no action |
| Nothing to show yet | `EmptyState`: icon, title, one sentence, the button that makes some | A loading list (`Loading`) or an error (`ErrorNotice`) |
| The top of a page | `PageHeader`: its h1 (the window's title too), a line, its actions | A card's title |
| Go to another page | `Sidebar`, the one bar on the left: an icon and a word per page, the page shown in blue | Moving within a page (`Tabs`) |
| Several things with the same facts, side by side | A table (`TABLE` in `components/table.ts`), a row group per thing, its problems in tinted rows under it | A few facts of one thing (a card) |

A choice of the booking (subdivision, sport, court, slot) is a button with `aria-pressed`,
larger than a filter because it is saved on press.
