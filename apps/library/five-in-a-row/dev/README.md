# Five in a Row: how it is built and checked

Nothing in `dev/` ships: a phone downloads only `package/`. This folder holds the checks that run without a browser,
on Node 22, from the app's folder (`apps/library/five-in-a-row/`):

```sh
node dev/check-rules.mjs    # five in a row on every size and edge, overlines by the rule, renju's forbidden points, draws, openings
node dev/check-game.mjs     # who moves, Undo, replay, saving and reading back (also damaged saves), the swap opening, puzzles
node dev/check-ai.mjs       # the computer: fives, blocks, open threes, wins by fours, legal moves in whole games, its time; every puzzle proved again (--quick: fewer)
node dev/check-i18n.mjs     # English, Slovak and Czech texts complete, alike and all used, the manifest's purposes in each language
node dev/check-page.mjs     # every control named in all languages, 48 px targets and the off switch's contrast in the CSS, then the page itself on a stand-in for the browser (dev/fake-dom.mjs) in eight scenarios
node dev/check-motion.mjs   # the motion: its curves and timings, the board's surfaces, every effect ending and the drawing stopping, less motion, a touch finishing the ending, and the page's result card and the computer's timing
```

To look at the game in a headless Chromium (Node 22 and a Chromium or its headless shell, `CHROME=…`):

```sh
node dev/shots.mjs --out <dir>   # the main screens in light and dark, at 200 % text and turned
node dev/film.mjs --out <dir>    # the moving moments frame by frame on a clock the script moves: a stone dropping, the computer's reply, a win (light and dark), a loss, Undo, replay, the start screen's picture, a sheet
```

`node dev/make-puzzles.mjs` makes `package/js/game/puzzles.mjs` again: the computer plays games against itself and
keeps positions where the side to move wins by fours alone. Run `check-ai.mjs` after it.

After a change to any file of `package/`, run `zapli library inventory apps/library/five-in-a-row --write`.

## The code

- `package/js/game/`: the game, with no drawing, so the checks can run it:
  - `rules.mjs`: the board, what wins under each rule, renju's forbidden points, the openings and point names;
  - `match.mjs`: one game as plain JSON: whose turn, the swap opening, Undo, the board after any move, saving;
  - `ai.mjs`: the computer: windows of five weighed for each side, a search for wins by fours, and an alpha-beta
    search that goes deeper while its time lasts; `ai-worker.mjs` runs it off the page's thread;
  - `puzzles.mjs`: the puzzles, made by `dev/make-puzzles.mjs`.
- `package/js/ui/`: the board on a canvas with its motion (drops, stones taken back, the computer's glance, the
  win, gliding zoom and coasting pan) and an invisible grid of buttons for screen readers (`board.mjs`); the
  materials and curves it shares with the start screen's picture (`art.mjs`) and that picture (`hero.mjs`); the
  sounds made with Web Audio (`sound.mjs`) and the texts (`strings.mjs`).
- `package/js/core/`: shared with other library games: repeatable randomness, dates, texts in three languages and
  saved values in Zapli's store with a local copy.
- `package/js/main.mjs`: the page: screens, the game, the computer's turns, puzzles, results, statistics, settings
  and the app's life cycle.

## Provenance

Everything the game shows and plays is made for it, in its own code, and nothing is loaded from anywhere:

- The boards' surfaces (the wood's grain, the slate's clouds, veins and flecks, the paper's fibres) are computed
  pixel by pixel from a hashed value noise in `art.mjs`; the stones, their shadows, the glows and the sparkles are
  drawn with canvas gradients and paths there too. Light falls from the upper left in all of them.
- The start screen's picture replays a short game written for it in `hero.mjs`; the drawing under it in
  `index.html` is the app's own and stays for a page without a canvas.
- Every sound is made with Web Audio as it plays (`sound.mjs`): filtered noise for the knock of a stone, sine and
  triangle notes for the rest.
- The interface's icons are drawn in `index.html` as SVG; fonts are the phone's own.
- No third-party code, art, sound or font, and no library from Zapli's shelf: plain canvas, CSS and SVG do it.
