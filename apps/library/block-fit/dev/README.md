# Block Fit: how it is built and checked

Nothing in `dev/` ships: a phone downloads only `package/`. This folder holds the checks that run without a browser,
on Node 22, from the app's folder (`apps/library/block-fit/`):

```sh
node dev/check-rules.mjs   # pieces, placing, clearing, points with runs, fit tests against brute force, undo, turning, saving, the end
node dev/check-dealer.mjs  # every dealt hand can be placed in full (an exhaustive search confirms), on random and played boards
node dev/check-daily.mjs   # a year of daily challenges from 2026-12-01, each met by its own moves and by a second search
node dev/check-i18n.mjs    # English, Slovak and Czech texts complete, alike and all used, the manifest's purposes in all three languages
node dev/check-page.mjs    # every id the code looks up is in index.html, the version, saving to Zapli's store and back
node dev/check-motion.mjs  # every effect ends on the board the game decided, calm and a tap's skip stop them, names
node dev/check-history.mjs # Back: the start screen is always the first entry, Back in a game opens its menu each time
node dev/check-press.mjs   # a tap turns a piece where it lies, a move or a resting finger lifts it, a tap never places
```

`check-motion.mjs` runs the drawing code on a stand-in canvas that records what is drawn: after a clear of two lines,
a clean board, a skip, calm effects and the end of a game, the last picture must be exactly the board (each block once,
its colour, its place) and every effect must have ended, so the draw loop stops. It also checks the timing curves, the
particles' lives, the start picture's scene, the result's burst, that reduced motion and calm effects turn every CSS
animation off, and that every control has a name in English, Slovak and Czech.

`check-daily.mjs` takes `--quick` (60 days), `--days <n>` and `--verbose` (one line a day).

One more script needs a Chromium (Playwright's cached headless shell, or any Chrome named in `CHROME`), driven over
the DevTools protocol with nothing but Node. It is not a check; it takes screenshots of every screen in light and dark,
at 100 % and 200 % text, upright and sideways, in English, Slovak and Czech, reports script errors and anything wider than the
screen, and always closes the browser:

```sh
node dev/shots.mjs --out <dir> [--only home-light,play-drag-light]
node dev/shots.mjs --film --out <dir> [--only film-clear,film-clean]
```

With `--film` it films the moving moments instead (picking up and landing a piece, a clear, a clean board, a piece
springing back, the end of a game, a deal, a daily star, the start screen, statistics), a folder of frames each. The
page's clock is stood in for, so each frame lands at an exact time after the move; `node tools/kit/img.mjs sheet` lays a
folder out as one contact sheet.

After a change to any file of `package/`, run `zapli library inventory apps/library/block-fit --write`.

## The code

- `package/js/game/`: the game, with no drawing and no sound, so the checks can run it:
  - `pieces.mjs`: the seventeen shapes, their orientations (turns) and how often the dealer draws each;
  - `board.mjs`: placing and clearing on the board's cells, the same on row masks for the searches, and the points;
  - `dealer.mjs`: the fair dealer, which deals only hands that can be placed in full and builds one when drawing
    keeps failing;
  - `solver.mjs`: a beam search that plays a fixed run of hands, for making daily challenges;
  - `daily.mjs`: the daily challenge of a date, made from the date alone and solvable by construction;
  - `game.mjs` runs Classic, Relaxed and daily games and saves the board and its undo copy. Classic
    and Relaxed read the current Turn pieces switch on resume. The default is off. A saved hand with
    no remaining move in its current orientations keeps its pieces, with one facing a playable way.
    The separate `usedTurning` flag keeps scores in the turning category across switches and undo.
    For earlier saves, the saved `turning` flag supplies that history. Daily games always disable turning.
- `package/js/render/`: the pictures, all on a 2D canvas (no WebGL and no library needed):
  - `paint.mjs`: the look: a block (a tinted resin tile lit from the upper left, with a glow within, a rim of light, a
    darker side and the colour's mark pressed in with patterns on), the board's slab and wells for light and dark, and
    the finished tiles kept as small pictures so a frame only stamps them;
  - `motion.mjs`: timing curves, the squash of a landing, a held piece's lean and the score's count, all pure;
  - `particles.mjs`: broken pieces, confetti and sparks with gravity, drag, spin, a bounce and a fixed life;
  - `renderer.mjs`: the play screen: the board, the tray, the piece in hand and every effect of the game's events
    (lift, fall and squash, the light's run and the break, shivering neighbours, the sweep and the shake, the clean
    board, the spring back, the deal, the turn, the end, the opening); it draws only while something moves;
  - `hero.mjs`: the start screen's scene, the daily card's thumbnail of today's board and the result card's burst.
- `package/js/audio/sound.mjs`: every sound, synthesised with Web Audio; a sound can start a moment ahead, so it lands
  with what moves.
- `package/js/ui/`: the texts (`strings.mjs`), the saved values with their checks (`progress.mjs`), what a press on a
  piece in the tray means (`press.mjs`: with turning on, a tap turns the piece where it lies, and it leaves the tray
  only when the finger moves or rests on it) and the page's
  history (`backstack.mjs`: the start screen is always the first entry, a game the one after it, added by the tap that
  starts it; Back in a game steps to the start screen's entry with the game still on screen and its menu open, and
  closing the menu steps forward again, so the page never adds an entry without a tap).
- `package/js/core/`: shared with the library's other games: repeatable randomness, dates, texts in two languages and
  saved values in Zapli's store with a local copy.
- `package/js/main.mjs`: the page: screens, dragging and dropping, the keyboard, the calendar, statistics, settings,
  results and the app's life cycle.
- `dev/bot.mjs`: the checks' own helpers, written apart from the game's code so they test it: brute-force fit tests,
  an exhaustive search for whole hands, random moves and a second search for daily challenges.

## How the dealer stays fair

`dealHand` draws three pieces by weight and looks for a way to place all three on the board as it is, in every order,
trying the best few places for each piece. A hand it finds a way for is dealt; otherwise it draws again. After eight
draws it builds a hand: a piece that fits, placed where it suits best, then a piece that fits the board that leaves,
then a third. A single block always fits (a board with no empty cell would be all full lines, which clear), so building
never fails. `check-dealer.mjs` confirms every dealt hand with an exhaustive search of its own, cell by cell.

## How a daily challenge is made

From the date's text alone (`rng.mjs`): a board of 8 × 8 or 10 × 10 with old blocks laid in mirror pairs and no full
line, and four or five hands. The search in `solver.mjs` plays the hands to clear as many old blocks as it can. The
target is either stars on old blocks its play cleared (preferring early ones, which leaves pieces to spare) or a number
of lines about seven tenths of what it cleared. A second search, aimed at that target from the start, must meet it too,
or the date takes its next candidate. Par is the fewest pieces the searches used. So every challenge is solvable by
construction, and `check-daily.mjs` proves it for a year: the carried moves through the game's rules, and a third,
independent search in `dev/bot.mjs` that never sees them.

## Provenance

- Code: written for this app. `package/js/core/store.mjs`, `i18n.mjs`, `dates.mjs` and `rng.mjs` are copied unchanged
  from the library's Bubbles (`apps/library/bubbles/package/js/core/`); the frame of `js/audio/sound.mjs`, the page's
  dialog, routing and life-cycle code in `js/main.mjs`, much of `css/app.css`, and the browser driver in
  `dev/shots.mjs` follow Bubbles' own. No third-party code.
- The piece set (`pieces.mjs`): written for this app; plain polyominoes plus the game's own plus, cup and slab.
- The daily challenges: generated on the phone by `js/game/daily.mjs` from each date; none is stored.
- The block colours, their material and marks, the board's slab (`js/render/paint.mjs`), every effect
  (`js/render/renderer.mjs`, `particles.mjs`, `motion.mjs`), the start screen's scene, the daily thumbnail and the
  result's burst (`js/render/hero.mjs`) and the icons in `index.html`: drawn in code for this app. No image files, no
  WebGL and no library from Zapli's shelf.
- Sounds: synthesised by `js/audio/sound.mjs`; no recordings.
- The app icon (`icons/svg/block-fit.svg` in the library): drawn for this app.
- Texts in English, Slovak and Czech: written for this app.
- Screenshots: taken in Zapli on an Android emulator from games played there on a fresh install (no personal data).
