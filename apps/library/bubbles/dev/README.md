# Bubbles: how it is built and checked

Nothing in `dev/` ships: a phone downloads only `package/`. This folder holds the checks that run without a browser,
on Node 22, from the app's folder (`apps/library/bubbles/`):

```sh
node dev/check-hex.mjs     # the grid's neighbours, finding a cell, a shot's path with its bounces, 4,000 random landings
node dev/check-rules.mjs   # matching, falling, pebbles, sparks, prisms, ripples, ceiling, endless rows, win, loss, saving
node dev/check-aim.mjs     # a shot flies along the line the player saw: a finger rolling as it lifts never turns it
node dev/check-levels.mjs  # every level and a year of daily levels cleared by the bot (--quick: 60 days, --verbose)
node dev/check-i18n.mjs    # English, Slovak and Czech texts complete, alike and all used, the manifest's purposes in all three languages
node dev/check-page.mjs    # ids, the version, saving to Zapli's store and back, every control's name, and the draw
                           # loop on a stand-in page: still scene, no frames; a touch or a key, frames again; ambient
                           # motion only for its window after a touch, never paused
node dev/check-motion.mjs  # the motion: every effect ends, on the outcome the game decided; calm and a tap skip the
                           # slow motion and the field's arrival; result counts end on their figure; every world's
                           # backdrop draws in light and dark; the start screen's shots all pop a group
```

One more script needs a Chromium (Playwright's cached headless shell, or any Chrome named in `CHROME`), driven over
the DevTools protocol with nothing but Node. It is not a check; it takes screenshots of every screen in light and dark,
at 100 % and 200 % text, upright and sideways, in English, Slovak and Czech, reports script errors and anything wider than the
screen, switches and choices under 48 × 48 px and button labels on more than two lines, and always closes the browser:

```sh
node dev/shots.mjs --out <dir> [--only home-light,play-aim-light]
node dev/shots.mjs --film --out <dir> [--only film-big]
```

With `--film` it films the moments that move instead, a folder of frames each (the start screen's picture, a level
starting, a big shot, a cleared level with its stars, a lost level, switching worlds). The game states come from the
bot as a saved game the page resumes; only this script slows the page's clock, so the frames spread across a moment.

After a change to any file of `package/`, run `zapli library inventory apps/library/bubbles --write`.

## The code

- `package/js/game/`: the game, with no drawing and no sound, so the checks can run it:
  - `hex.mjs`: the field's fixed size (352 × 600 units; the page scales it to the screen), the hexagonal grid, a
    shot's path with its wall bounces and the cell it settles in. The aim line draws exactly this path;
  - `rules.mjs`: matching, sparks, ripples, prisms and what falls once nothing holds it;
  - `game.mjs`: one game in play: the waiting bubbles, the shot in the air, the score, the ceiling, endless rows and
    the charge. It reports what happens as events and saves to plain JSON (`snapshot`, `restoreGame`);
  - `generate.mjs`: the 24 shapes, filling a shape with colours in small patches from a seed, the daily level of a
    date and endless rows;
  - `levels.mjs`: the 60 levels, five worlds of twelve, each a shape with its difficulty.
- `package/js/render/`: `sprites.mjs` paints each bubble once (glass, with its colour's mark), its halo and the glint
  that moves with the light; `backdrop.mjs` the worlds' living backdrops (still layers painted once, what moves
  computed from the time alone); `renderer.mjs` draws each frame and the effects the game's events start, after the
  game has decided them; `hero.mjs` the start screen's picture (a launcher that plays by itself) and the level picker's
  window onto a world.
- `package/js/audio/sound.mjs`: every sound, synthesised with Web Audio.
- `package/js/ui/`: the texts (`strings.mjs`), saved progress (`progress.mjs`) and the timing of the motion
  (`motion.mjs`).
- `package/js/core/`: shared with the library's other games: repeatable randomness, dates, texts in two languages and
  saved values in Zapli's store with a local copy.
- `package/js/main.mjs`: the page: screens, the calendar, the game loop, aiming, results, settings and the app's life
  cycle.

## Motion and the battery

The loop draws only while something moves. Ambient motion (the backdrops, the start screen's picture, the level
picker's window and the screens' gentle glows) runs for five seconds after the last touch or key on the screen on show
(and on arriving at the start screen), slowing to a stop over the last second; then the page asks for no frame until
the next touch. It never runs while the game is paused, the page is hidden or effects are calm. Effects of play (a
shot, pops, falls, a big moment, a clear) end within a few seconds by themselves, and a tap skips the slow motion, the
field's arrival, the wait before a result and the result's count. The field is drawn at most at twice the screen's
CSS pixels; the backdrops' still layers at about half of that, which also softens them into the distance.

## Provenance

Everything in `package/` was written for this app: the code, the bubbles and the worlds' backdrops (drawn with canvas
when the app runs, from shapes in the code), the icons in `index.html` and every sound (synthesised with Web Audio as
it plays). There is no third-party code, art, font or sound in it, and it loads nothing from Zapli's library shelf.

## Making or changing levels

A level is a shape and a difficulty (`levels.mjs`, `specFor`): rows, colours, how large a patch of one colour may grow,
pebbles, sparks and how many shots that pop nothing bring the ceiling down. The number of shots follows from the
bubbles and the colours. Run `node dev/check-levels.mjs --verbose`: its bot must clear every level with the shots it
gives, starting from the level's own seed, which gives the player the same bubbles. A level the bot cannot clear takes
the next seed through `SALT` in `levels.mjs`. Shapes use only + − × ÷ and square roots, so a level is the same on every
phone.
