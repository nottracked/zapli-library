# Snake: how it is built and checked

Nothing in `dev/` ships: a phone downloads only `package/`. This folder holds the checks that run without a browser,
on Node 22, from the app's folder (`apps/library/snake/`):

```sh
node dev/check-rules.mjs    # the same seed and turns give the same game in every mode; nothing appears on a taken cell;
                            # the turn queue (two quick turns, a turn back, a turn on the wrap edge, turn storms);
                            # grace; every pick-up and its end; portals, keys and gates, stones, the exit, fruit in
                            # order; heads meeting; bursts and their credit; saving and resuming mid-game; a resumed
                            # run waiting for the player (no time passes and nothing moves until the first input)
node dev/check-journey.mjs  # all 48 levels completed by the bot with three stars; no duplicates; one new thing per
                            # chapter (--verbose prints every level as a picture)
node dev/check-puzzles.mjs  # every board solved, its minimum proved by search, its stored solution played through the
                            # game; the greedy way is never already best; no board repeats another, turned or mirrored
node dev/check-arena.mjs    # computer snakes never move illegally or crash while a way is open; each temperament
                            # measured; no deadlock; the scripted player reaches the top (--rounds n)
node dev/check-modes.mjs    # scoring per mode, Rush's combo, multiplier and clock, stars, records, missions, rank,
                            # achievements and every look unlocked by play, the daily challenge and its streak
node dev/check-i18n.mjs     # English, Slovak and Czech complete, alike and all used; number groups; the manifest's purpose
node dev/check-page.mjs     # ids, version, no network, saving and resuming through the store in every mode, every
                            # control's name and size, level numbers that never break, and the draw loop on a
                            # stand-in page (a resumed run waits after Resume, Back and the app coming back)
node dev/check-motion.mjs   # the body between cells, every effect ending on what the game decided, a tap and calm
                            # effects, the result's count, no endless CSS animation
node dev/check-history.mjs  # Back: the start screen is the first entry, Back pauses a game and resumes it, no entry
                            # added without a tap
node dev/check-controls.mjs # scripted finger paths (drift, a thumb's arc, a curl, a wobble, Ls, a zigzag, diagonals,
                            # flicks, a slip) at 60 and 120 Hz in Classic and the arena: the turns the game takes;
                            # early turns at every moment of a step (--verbose prints each path)
```

`node dev/make-data.mjs` writes `package/js/game/data.mjs`: the salt of each Journey level that its bot completes,
the level's star targets from the bot's run, and the Puzzle boards (generated from seeds, solved by `dev/solver.mjs`,
kept only when the greedy way fails or is longer than the minimum).

`node dev/shots.mjs --out <dir>` takes screenshots of every screen in a headless Chromium (light, dark, 200 % text,
English, Slovak and Czech) and reports script errors, overflow and small targets; `--film` films the moments that move (a
bite, a crash, a rival cut off, a level cleared). It always closes the browser.

After a change to any file of `package/`, run `zapli library inventory apps/library/snake --write`.

## The code

- `package/js/game/`: the game, with no drawing and no sound, so the checks run it:
  - `board.mjs`: cells, directions, steps over edges and through portals, rolling stones, shortest ways and room;
  - `engine.mjs`: one game in any mode: snakes, food, pick-ups and their effects, keys and gates, the exit, the clock,
    combos, the goal; events per step; `snapshot` and `restoreGame`;
  - `bots.mjs`: the arena's computer snakes (hunter, coward, hoarder, wanderer) and the autopilot;
  - `levels.mjs`: Journey's eight chapters, each level built from its number and salt;
  - `modes.mjs`: Classic, Rush, Arena, Puzzle, the daily challenge and the practice boards as game definitions;
  - `clock.mjs`: the clock of a real-time game (frame time in, steps out), which holds a resumed run until the
    player's first swipe, tap or key, and takes the player's turns: one that comes in the first third of a step is
    taken from the cell the head is leaving (`engine.mjs` takes the step again with it), the rest wait for the next
    step;
  - `progress.mjs`: settings, records, statistics, missions, rank, achievements and looks;
  - `data.mjs`: written by `dev/make-data.mjs`.
- `package/js/render/`: `renderer.mjs` draws a game (the board, the things on it, the snakes as smooth lit bodies,
  the effects the game's events start); `palette.mjs` holds the skins and board themes.
- `package/js/audio/sound.mjs`: every sound, synthesised with Web Audio.
- `package/js/ui/`: texts (`strings.mjs`), the history (`backstack.mjs`), the timing of motion (`motion.mjs`) and the
  swipe reader (`swipe.mjs`: one turn per swipe once the finger has gone 20 px clearly along one axis; only a clear
  bend of 32 px across turns again, so drift, a thumb's arc or a curl as it lifts never turn twice).
- `package/js/core/`: shared with the library's other games: repeatable randomness, dates, texts in two languages and
  saved values in Zapli's store with a local copy.
- `package/js/main.mjs`: the page: screens, the game loop, controls, results, settings and the app's life cycle.

## Motion and the battery

The loop draws only while something moves: a game that runs, an effect that plays, or the start screen's snake for
five seconds after a touch (it then finishes its step and rests). A paused game, a mode's screen, a game waiting
for its first swipe and a resumed run waiting for the player ("Swipe to go on") draw nothing. Every effect ends by
itself within a second and a half, and a tap ends it at once;
calm effects (Settings, or the phone's reduced motion) play no bursts, shaking or ripples.

## Provenance

Everything in `package/` was written for this app: the code, the levels (built by code from seeds and proved by the
bot), the puzzles (generated from seeds and solved by search), the snakes, boards and icons (drawn with canvas or
inline SVG from shapes in the code), the names of the computer snakes, and every sound (synthesised with Web Audio as
it plays). There is no third-party code, art, font, level set or sound in it, and it loads nothing from Zapli's
library shelf.
