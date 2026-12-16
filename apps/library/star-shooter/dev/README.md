# Star Shooter: how it is built and checked

Nothing in `dev/` ships: a phone downloads only `package/`. This folder holds the checks that run without a browser,
on Node 22, from the app's folder (`apps/library/star-shooter/`):

```sh
node dev/check-waves.mjs    # every sector's waves and every boss as data: spawns in the entry band, every path
                            # leaves the field, every wave ends within 45 s, hazards, shot speeds, boss phases and
                            # movement; the same for 600 endless waves and a year of daily runs
node dev/check-sim.mjs      # the same seed and inputs give the same run; save and resume mid-wave and mid-boss;
                            # collisions, fairness by construction, scoring, pick-ups, upgrades, pool budgets
node dev/check-bot.mjs      # bots play: the whole campaign and each sector on normal with no unavoidable hit, the
                            # easy campaign with a clumsy bot, 180 s of endless play, the upgrade economy
                            # (--quick: only the main runs; --verbose: times, hits, shards)
node dev/check-i18n.mjs     # English, Slovak and Czech texts complete, alike and all used, no broken number groups
node dev/check-page.mjs     # ids, version, saving to Zapli's store and back, a run's results, every control's name,
                            # and the real page script on a stand-in page: the draw loop starts and stops as it should
node dev/check-motion.mjs   # every boss's break ends on time in full and calm effects; a tap ends it; particles hold
                            # their budget; every sea draws; no endless CSS animation
node dev/check-history.mjs  # Back: leaves from the start screen, pauses a run, never skips an entry; and on the real
                            # page script, every way off a result card (Back, also after a Back in the gap before
                            # it, and each of its buttons) ends on a working screen
```

`dev/standin.mjs` is the stand-in page both `check-page` and `check-history` run the real page script on.

`node dev/shots.mjs --out <dir> [--only a,b] [--film]` takes screenshots (or, with `--film`, frames of the moments
that move: a boss breaking apart in full and calm effects, the tide, a busy wave, the start screen) in a headless
Chromium (Playwright's cached headless shell, or any Chrome named in `CHROME`). It is not a check; it reports script
errors, anything wider than the screen, controls under 48 px and button labels on more than two lines, and always
closes the browser.

After a change to any file of `package/`, run `zapli library inventory apps/library/star-shooter --write`.

## Fair, and what "avoidable" means

The game is fair by construction (`js/game/consts.mjs`): no enemy shot starts within 120 units of the ship, below 62 %
of the field or outside it, or faster than 230 units a second; creatures glow before every volley; lanes of light warn
for at least 0.8 s and never cover more than half the field at once; a wall of shots always leaves a gap of 64 units
or more; a hit is followed by 1.6 s without harm and clears the shots close by. Enemy shots are drawn last, with a
dark edge, so they read on any background.

`dev/play.mjs` judges every hit a bot takes. A hit was **avoidable** when, from the run's state 0.5 s before it, a
straight flight at 300 units a second (well under the ship's top speed of 820) to some point within 150 units (staying
put, or 24 directions at 45, 90 and 150 units) keeps the ship unharmed until 0.25 s after the hit. The check proves
the judge itself: a ship that never moves is hit and every one of those hits was avoidable; a ship closed in by a ring
of shots at close range (which the game never fires) was not.

The steady bot looks 0.7 s ahead and flies at 380 units a second; the clumsy bot plans five times a second, sees 0.4 s
ahead, flies at 230 and wanders instead of aiming. An "average run" for the economy is the clumsy bot on normal from
the first sector: it brings home about 370 shards, the cheapest upgrade costs 90 and all of them 5,120, so every
upgrade is within 14 average runs.

## The code

- `package/js/game/`: the game, with no drawing and no sound, so the checks can run it:
  - `consts.mjs`: the field (360 × 640 units), the ship, fairness limits, budgets and difficulties;
  - `paths.mjs`: flight paths, each a function of time alone (dive, sine, swoop, hover, cross, zigzag);
  - `enemies.mjs`, `bosses.mjs`, `sectors.mjs`: the creatures, the five great creatures (parts, phases, movement,
    patterns) and the five sectors' waves, all as data;
  - `gen.mjs`: endless waves from a seed and the daily run of a date (whole-number randomness only, so a date gives
    the same run on every phone);
  - `upgrades.mjs`: the hangar's upgrades, their costs and what they do;
  - `sim.mjs`: one run in fixed steps of 1/60 s, its pools, collisions, scoring, pick-ups, the tide, bosses, saving
    (`snapshot`, `restoreRun`) and the look ahead the bot uses (`threatsAt`).
- `package/js/render/`: `sprites.mjs` paints every picture once with canvas paths; `backdrop.mjs` the sectors' seas
  (gradient, two nebula layers, three star layers, set pieces) in tiles that scroll at their own speeds; `fx.mjs` the
  effects (particles in fixed typed arrays, debris cut from the pictures, shockwaves, the camera); `renderer.mjs` draws
  each frame and the boss's break; `hero.mjs` the start screen's scene, the hangar, sector cards and portraits.
- `package/js/audio/sound.mjs`: every sound, synthesised with Web Audio as it plays.
- `package/js/ui/`: the texts (`strings.mjs`), saved progress and run results (`progress.mjs`), the timing of the
  motion and steering (`motion.mjs`) and Back (`nav.mjs`).
- `package/js/core/`: shared with the library's other games: repeatable randomness, dates, texts in two languages and
  saved values in Zapli's store with a local copy.
- `package/js/main.mjs`: the page: screens, the loop, the finger and keys, a run's life, results, hangar, almanac,
  statistics, settings and the app's life cycle.

## Motion and the battery

During play the loop draws every frame. Paused, it draws until the last effect has ended and then asks for no frame
until the next touch. The start screen's scene moves for five seconds after the last touch and then stops. Effects of
play end by themselves; a boss's break is over within about 1.5 s of its last part (a tap ends it at once); slow
motion lasts 0.6 s; there is never a full-screen flash. Calm effects (the phone's reduced motion, or the setting)
remove the shake, the zoom and the slow motion, thin the particles to a third and slow the sea. Particles live in
fixed arrays of 1,600 (420 when calm); the field is drawn at most at twice the screen's CSS pixels and the sea's tiles
at about 70 % of that.

## Provenance

Everything in `package/` was written for this app: the code, the ship, creatures, great creatures, finds and seas
(drawn with canvas paths when the app runs, from shapes in the code), the icons in `index.html`, the waves, bosses and
texts, and every sound (synthesised with Web Audio as it plays). There is no third-party code, art, font, level or
sound in it, and it loads nothing from Zapli's library shelf. The shared modules in `js/core/` come from the library's
own games.

## Changing waves and bosses

A wave is groups and hazards (`sectors.mjs`); a boss is parts and phases (`bosses.mjs`). After a change run
`node dev/check-waves.mjs` (the data's limits) and `node dev/check-bot.mjs --verbose` (the bots must still clear
every sector without an unavoidable hit, and the economy must stay within its runs).
