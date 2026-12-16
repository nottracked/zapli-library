# Air Hockey: how it is built and checked

Nothing in `dev/` ships: a phone downloads only `package/`. This folder holds the checks that run without a browser,
on Node 22, from the app's folder (`apps/library/air-hockey/`):

```sh
node dev/check-physics.mjs  # no tunnelling at the speed cap (thousands of shots and strikes on every table), pinned
                            # pucks, energy that never grows by itself, every puck back in reach, goals counted once
node dev/check-ai.mjs       # the computer in its half and within its speed, its reaction time, each strength beating
                            # the one below, a scripted player beating the strongest, matches ending on every table
node dev/check-match.mjs    # first to a target, timed with sudden death, practice, serves (never onto a mallet,
                            # wherever it stands, and a finger held on the serve spot scores no goal but its first
                            # push), the comeback goals, two pucks, saving and resuming exactly at any moment, the
                            # rally (only hits that alternate between the ends, never a rebound off a mallet held
                            # still), the statistics
node dev/check-i18n.mjs     # English, Slovak and Czech texts complete, alike and all used; number groups never break
node dev/check-page.mjs     # ids, the version, saving, every control's name (on the control, never from text
                            # inside aria-hidden) and size, the space above Settings' headings, and the draw loop with the
                            # real page script on a stand-in page: still when nothing moves, a goal and its replay,
                            # a tap that skips it, a finger that stays on the serve spot, pause, Back, leaving a
                            # practice
node dev/check-motion.mjs   # every effect ends, on the outcome the match decided; calm and a tap skip them; the
                            # replay's timing; no endless CSS animation
node dev/check-history.mjs  # Back: one Back leaves the start screen; in a match Back pauses and Back plays on
```

`--quick` makes the physics and computer checks shorter.

Two more need a Chromium (Playwright's cached headless shell, or any Chrome named in `CHROME`), driven over the
DevTools protocol with nothing but Node through `dev/browser.mjs`, which gives each page a web server of its own (so
each has its own saved values) and always closes the browser. Each run makes a fresh browser profile and deletes it;
`CHROME_PROFILE` names a folder to reuse and keep instead:

```sh
node dev/check-layout.mjs [--shots <dir>]  # the words on the play screen fit at 100 and 200 % text, in English,
                                           # Slovak and Czech, against the computer and for two: sudden death and the serve
                                           # each show an announcement that lies whole on the table (never across
                                           # the rail into a band), on the screen and on at most two lines; the
                                           # table keeps its size; once it is over no text covers a goal mouth
node dev/shots.mjs --out <dir> [--only home-light,result-light]  # every screen, light and dark, 100 % and 200 %
node dev/shots.mjs --film --out <dir>                            # frames of a goal, its replay, a hard shot
node dev/shots.mjs --touch                                       # two fingers at once, each moving its own mallet
```

After a change to any file of `package/`, run `zapli library inventory apps/library/air-hockey --write`.

## The code

- `package/js/game/`: the game, with no drawing and no sound, so the checks can run it:
  - `table.mjs`: the table's size in units (360 × 640), the goals, the posts, the rounded corners and the four tables;
  - `physics.mjs`: fixed steps; every contact found at its exact time by sweeping circles along their paths (walls,
    posts, bumpers, moving mallets, the other puck); a mallet eight times as heavy as the puck, a puck squeezed against
    a wall squirting out along it; the table's air that moves a stopped puck off the centre line;
  - `ai.mjs`: the computer: what it sees is a moment old, it moves no faster than its level allows, it defends the line
    in front of its goal and strikes a puck in its half, straight or off a side wall;
  - `match.mjs`: one match in steps of 1/120 s: the rules, the score, the clock, the serve, the replay's recording,
    events, and saving to plain JSON (`snapshot`, `restoreMatch`).
- `package/js/render/`: `art.mjs` paints the room, the rails, the frosted ice and its markings, the brass posts, the
  mallets and the pucks once per size and look; `renderer.mjs` draws each frame and the effects the match's events
  start, after the match has decided them.
- `package/js/audio/sound.mjs`: every sound, synthesised with Web Audio: short sounds that contacts and the match's
  moments start, and nothing that plays on while the puck glides.
- `package/js/ui/`: the texts (`strings.mjs`), settings and statistics (`records.mjs`), the timing of the motion
  (`motion.mjs`) and the page's history (`backstack.mjs`).
- `package/js/core/`: shared with the library's other games: repeatable randomness, texts in three languages and saved
  values in Zapli's store with a local copy.
- `package/js/main.mjs`: the page: screens, the start screen's choices, the match loop, touches, the goal and its
  replay, results, statistics, settings and the app's life cycle.

## Two fingers at once

Each pointer belongs to the half of the table it started in until it lifts, so two players move their mallets at the
same time, and a finger that slides over the centre line keeps its own mallet, which stops at the line. Against the
computer or in practice any touch moves the player's mallet. The table is never scaled or turned by an animation; a
goal's jolt moves the picture a few pixels only while the play is stopped.

## Motion and the battery

Announcements (sudden death, and whose puck it is after a goal) land on the table as a card for a moment and fade,
or go at the next touch of the table. They never sit in the bands at the ends: a band is only as large as its score
plate, and the phone's text size makes a sentence far wider than the room beside it. In sudden death the plates'
clocks give way to a gold bolt badge in the same cell, so the plates, the bands and the table keep their size.

The loop draws while anything moves: the puck, a mallet, an effect, a goal and its replay, the clock of a timed match.
When the puck rests and nobody touches the table, it asks for no frame. The start screen's table, where two computers
play, moves for five seconds after a touch. Calm effects (the phone's reduced motion, or the setting) leave out the
jolt, the spray of ice, the rings and the replay.

## Provenance

Everything in `package/` was written for this app: the code, the table, rails, mallets and pucks (painted with
canvas when the app runs, from shapes in the code), the icons in `index.html` and every sound (synthesised with Web
Audio as it plays). The files in `js/core/` (`store.mjs`, `i18n.mjs`) and `js/ui/backstack.mjs` come from the
library's own games. There is no third-party code, art, font or sound in it, and it loads nothing from Zapli's
library shelf.
