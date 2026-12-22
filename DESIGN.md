# Design notes

The app is a railway journey through Italy, Switzerland and France, so the interface borrows from
European station signs, paper tickets and departure boards, not from generic app cards.

## Rules

- **No floating cards.** Lists are rows separated by hairlines. Only real objects get a surface:
  the station sign, tickets, the departure board, the bottom sheet.
- **One radius scale.** `--r` (6px) for anything you touch or that is an object (buttons, inputs,
  tickets, board, sheet). `--r-tag` (3px) for small tags. No pills anywhere.
- **No gradients, glows, emoji or drop shadows.** Depth comes from contrast and hairlines.
- **Colour is never the only signal.** Every status has a text label; the colour swatch is extra.
- **Signal yellow is a fill, never text on the light theme.** Text on yellow is always `#111`.
  On the light theme, yellow marks (progress segments, ticks, "you are here" squares, primary
  buttons) get a dark edge (`--signal-edge`), because yellow and pale grey have almost the same
  lightness.
- **Tap targets: 48px for the main controls** (buttons, segmented controls, ticks, links, inputs),
  and never under 44px (the update banner and toast buttons, the settings gear). The exception is
  a link inside a line of text, like "Book on trenitalia.com". Primary actions are full width at
  the bottom of their block.
- **Copy:** plain, short, second person ("you"). No "I", no hype words, no exclamation marks.

## Tokens (css/app.css)

| Token | Dark (default) | Light | Use |
|---|---|---|---|
| `--bg` | `#0f1424` | `#eef1f6` | page |
| `--surface` | `#171d31` | `#ffffff` | tickets, sheet, inputs |
| `--line` | `#2a3350` | `#d3d9e4` | hairlines |
| `--ink` | `#eef1f7` | `#0f1424` | main text |
| `--ink-2` | `#b3bccd` | `#3c465c` | secondary text |
| `--ink-3` | `#8a95ab` | `#5a6479` | labels, captions (≥ 4.5:1 on `--bg`) |
| `--sign` | `#1f3c88` | same | station sign, header band, theme-color |
| `--signal` | `#ffcc00` | same | active tab, primary button, "next" marker (fill only) |
| `--signal-edge` | `#ffcc00` | `#0f1424` | outline of yellow marks |
| `--board` | `#05070d` | same | departure board |
| `--ok` | `#3ccf86` | `#11804a` | halal / booked |
| `--calm` | `#4cc3d9` | `#0a6f86` | veg / seafood backup |
| `--warn` | `#ffa24c` | `#a64f00` | to book, ask |

## Type

- **Display** (station sign, ticket stations, tab labels): system condensed faces only, nothing to
  download: Avenir Next Condensed (iPhone), Roboto Condensed via `sans-serif-condensed` (Android),
  Bahnschrift (Windows; it is based on the DIN lettering of German road and rail signs), Arial
  Narrow, then the plain system sans. The city name is fitted to the sign width in JS
  (`fitSign` in app.js, 28–72px), so any fallback still fits.
- **Body:** the phone's system font (`-apple-system`, Roboto, Segoe UI).
- **Times:** `tabular-nums`; the departure board uses the system monospace.

## Components

- **Station sign** (header): full-bleed cobalt band, white inset pinstripe, local city name in
  condensed capitals (ROMA, FIRENZE, ZÜRICH), a small line above for the day and date, and an
  en-route state ("On the way · arrives 12:40") between departure and arrival.
- **Trip ticket** (Today, before the trip): the whole route as one ticket, ROMA to PARIS with a
  square per stop, and a yellow stub with the days to go.
- **Ticket** (transfers): surface with a perforation and side notches. Times in a left column,
  stations in condensed capitals, legs joined by a line, "Change · 31 min" between legs, status tag,
  alternative and where to book below the perforation, passengers line at the foot.
- **Departure board** (prayer times, next prayer): near-black panel, yellow monospace rows; the next
  prayer is inverted (black on yellow); past rows are dimmed.
- **Day strip** (the plan on Today): a segmented control that scrolls sideways, one button per day of
  the trip. The current date reads "Today". Changing the day never moves the page.
- **Tick list** (to-dos, still to book): a timetable with a 48px tick on the right. Ticked rows fold away
  under "Done" or "Booked by you" and can be brought back.
- **Folds** (tickets, phrases, rates, emergency numbers per country): a hairline row that opens in place.
  Each has a `data-k` name, so it stays open when the page refreshes.
- **Wide screens** (700px and up, the unfolded Fold): Today and Trip split into two columns (`.cols`),
  what you need now on the left; place lists run two across. The sign keeps its full width.
- **Timetable** (the day's plan, settled bookings): time column plus text, next item marked. A day
  with no times at all drops the time column. In bookings the status sits in a capped right-hand
  column and wraps onto two lines when it's long.
- **Place row:** tick square, name, meta line (category, price, pick flag, distance), reason,
  details rows (Cost, Best time, Heads-up, Halal), text links (Map, Walk, Source).
- **Route line** (city picker, Trip tab): vertical line with a stop marker per city, current stop
  filled yellow, past stops filled, future stops hollow.
- **Tabs:** six text labels in condensed capitals. The active tab is a yellow block.
- **Show card** (taxi address, phrases): black full screen, large white text in the local language,
  English small underneath for us, screen kept awake, one Close button.
- **Call rows** (emergency, embassies): the number as a big underlined condensed link (48px tall),
  what it's for beside it; numbers line up in one column. "Call 112" is the one primary button.
- **App icon** (`tools/make-icons.ps1`): the sign again. Cobalt plate, white border, "N&N" in
  Bahnschrift, one yellow bar. The maskable icon drops the border and keeps to the middle 66%.
