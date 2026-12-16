# Checkers: how it is built and checked

Nothing in `dev/` ships: a phone downloads only `package/`. This folder holds the checks that run without a browser,
on Node 22, from the app's folder (`apps/library/checkers/`):

```sh
node dev/check-rules.mjs    # move counts from the start against the published ones, every rule in hand-built positions, refusals, every draw rule, notation
node dev/check-game.mjs     # Undo and Redo, a capture made square by square, saving and reading back at every move (mid-capture too), damaged saves
node dev/check-ai.mjs       # thousands of games for legal moves, each strength beating the one below, time per move, every practice position proved (--full: more)
node dev/check-i18n.mjs     # English, Slovak and Czech texts complete, alike and all used, no-break spaces in number groups, the manifest's purpose in each language
node dev/check-page.mjs     # names and targets of every control, then the page itself on a stand-in for the browser (dev/fake-dom.mjs) in nine scenarios, two players across the table and passing the phone among them
node dev/check-motion.mjs   # every move's motion ends on the position after it, captured pieces in their tray slots, timings, a tap and less motion, the loop stopping, the board's turn to the next player, taps read on the board the finger saw and the nearest square that does something
node dev/check-history.mjs  # history entries only from taps; one Back from the start screen leaves the app
```

To look at the game in a headless Chromium (Node 22 and a Chromium or its headless shell, `CHROME=…`):

```sh
node dev/shots.mjs --out <dir>   # the main screens in light and dark, at 200 % text, turned, flat and calm, both two-player seatings
node dev/film.mjs --out <dir>    # the moving moments frame by frame on a clock the script moves (page tasks run between frames, as in a browser)
```

`node dev/make-practice.mjs` makes `package/js/game/practice.mjs` again: the computer plays games against itself and
keeps positions where exactly one move wins pieces against the best defence. Run `check-ai.mjs` after it.

After a change to any file of `package/`, run `zapli library inventory apps/library/checkers --write`.

## The code

- `package/js/game/`: the game, with no drawing, so the checks can run it:
  - `rules.mjs`: the three rule sets, the board, every legal move (captures with their paths, flying kings, the
    capture rules), the end of a game and its draws, square names and why a move is refused;
  - `match.mjs`: one game as plain JSON: who plays, Undo and Redo, a capture made square by square, saving;
  - `ai.mjs`: the computer: an alpha-beta search with a table of positions seen, captures searched to their end and
    a judgement of a position; the four strengths; the proofs of practice positions. `ai-worker.mjs` runs it off the
    page's thread;
  - `practice.mjs`: the practice positions, made by `dev/make-practice.mjs`.
- `package/js/ui/`: the board (`board.mjs`) with its lit 3D drawing (`board3d.mjs`, three.js from Zapli's shelf) and
  its flat drawing (`board2d.mjs`), the motion of a move as plain maths (`motion.mjs`), the boards' surfaces and
  colours (`looks.mjs`), the sounds (`sound.mjs`) and the texts (`strings.mjs`).
- `package/js/core/`: shared with other library games: texts in three languages and saved values in Zapli's store with
  a local copy.
- `package/js/main.mjs`: the page: screens, games, the computer's turns, refusals and their reasons, replay,
  practice, statistics, settings and the app's life cycle.

## Provenance

Everything the game shows and plays is made for it, in its own code:

- The rules are the traditional games' rules, written in our own words from public descriptions of them. The move
  counts the checks compare with are published figures for the start positions (a public integer sequence for
  English checkers and an engine author's published counts for international draughts); no code was taken.
- The practice positions come from games the app's own computer played against itself (`dev/make-practice.mjs`),
  each proved by the app's own search.
- The boards' surfaces (wood grain, marble veins, slate) are computed pixel by pixel from a hashed value noise in
  `looks.mjs`; the pieces are turned shapes (three.js `LatheGeometry`) or canvas gradients drawn in `board2d.mjs`;
  the crown is a shape drawn in the code. The start screen's picture and the icons are SVG written for the app.
- three.js 0.160.0 (MIT) comes from Zapli's built-in library shelf by its pinned address; nothing else is loaded.
- Every sound is made with Web Audio as it plays (`sound.mjs`): filtered noise for wood and stone, sine and
  triangle notes for the chimes.
- Fonts are the phone's own.
