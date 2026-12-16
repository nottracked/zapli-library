# Decide: how it is built and checked

Nothing in `dev/` ships: a phone downloads only `package/`. This folder holds the checks that run without a browser,
on Node 22, from the app's folder (`apps/library/decide/`):

```sh
node dev/check-fair.mjs    # every draw is uniform over many trials (chi-square at p = 1e-6) and respects weights; dice, coin, numbers, names, teams
node dev/check-wheel.mjs   # reading pasted lists, slices, every spin lands on the option drawn, ticks, colours, taking winners out
node dev/check-store.mjs   # wheels, lists, tools, settings and history saved and read back; damaged saves; Zapli's store
node dev/check-i18n.mjs    # English, Slovak and Czech texts complete, alike and all used
node dev/check-page.mjs    # the page itself, on a stand-in for the browser (dev/fake-dom.mjs), in twelve scenarios
node dev/check-motion.mjs  # dice solids and their symmetries, throws (every die shows its drawn value, flat, inside the tray, in time), the coin's flight, the wheel's run-on, the pointer, the draw loop stopping, the calm versions
```

`node dev/shots.mjs --out <dir>` takes screenshots in a headless Chromium (Playwright's cached headless shell, or any
Chrome named in `CHROME`), driven over the DevTools protocol with nothing but Node, from fictional saved values.
`--film` takes frames across a wheel spin, two dice throws and a coin flip instead, on a clock the script steps, so
each frame shows its moment however slowly the software renderer draws; `--shelf <dir>` answers the page's request
for three.js from a local copy of the library shelf (`three@0.160.0/build/three.min.js` inside it), so neither needs
the network. Contact sheets of the frames make the motion easy to judge.

After a change to any file of `package/`, run `zapli library inventory apps/library/decide --write`.

## The code

- `package/js/core/`: `fair.mjs` draws every result from the phone's cryptographic generator, with rejection so no
  result is favoured; `store.mjs` keeps values in Zapli's store with a local copy; `i18n.mjs` the texts in two
  languages; `dates.mjs` the days of the history.
- `package/js/tools/`: the logic without drawing, so the checks can run it:
  - `wheel.mjs`: reading a typed or pasted list (list marks, weights, a weight column), slices by weight, which slice
    is under the pointer, the landing turn for the option drawn, how a spin slows (`1 - (1 - u)^2.6`), the edges
    passed (ticks), the colour sets;
  - `draws.mjs`: dice, the coin, numbers in a range, names and teams;
  - `saved.mjs`: what the app keeps and how a damaged save is read;
  - `starters.mjs`: the four wheels of a first start, in English, Slovak and Czech.
  - `dice-geometry.mjs`: the six dice as solids (faces found from the corners, values with opposite faces adding up
    to sides + 1, the four-sided die read at its top corner), a rounded copy for the picture (flat faces, edges and
    corners as parts of spheres around a smaller solid) and the turns of each die onto itself;
  - `dice-physics.mjs`: a throw worked out in full before it is shown: rigid dice touching the tray and each other
    through the corners of their faces, 240 steps a second, a gentle tip towards the face a die is falling onto, and
    a short setting down at the end; a throw that ends with a die leaning or on another is thrown again;
  - `coin-motion.mjs`: the coin's leap, turns, landing, hop and ever faster wobble, ending on the side drawn;
  - `wheel-motion.mjs`: the wheel running a hair past its stop and rocking back, inside the slice drawn and within
    the spin's time, and the pointer flap as a spring the pegs push aside;
  - `vec.mjs`: vectors and turns (quaternions) on plain arrays.
- `package/js/ui/`: the wheel on a canvas with its gestures, pointer, motion blur, the winner's lift and confetti
  (`wheel-view.mjs`); the 3D dice tray (`dice-view.mjs`) and coin (`coin-view.mjs`) with what they share
  (`three-stage.mjs`: three.js and WebGL found or not, the renderer, lights and the light around the scene); the
  draw loop that stops when nothing moves (`loop.mjs`); the odometer digits and the dealt cards (`reveal.mjs`); the
  sounds made with Web Audio (`sound.mjs`) and the texts (`strings.mjs`).
- `package/js/screens/`: the wheel screen with the saved wheels and the editor (`wheel.mjs`), dice, coin and number
  (`tools.mjs`), and names (`names.mjs`).
- `package/js/main.mjs`: routes and tabs, the history, settings, sharing, the big result, shaking, and the app's life
  cycle.

A spin draws its result first (`fair.weighted` over the slices' weights), then picks a point inside that slice (12 % to
88 % across it, so the pointer is never on an edge) and plans the turn so the wheel stops exactly there. A flick sets
the starting speed; the length setting sets the time. Dice, the coin and numbers work the same way: the result is
drawn, then shown. A throw of the dice is simulated without looking at the values; once it is known which face of
each die ends on top, the die's picture is turned by the symmetry of the solid that puts the drawn value on that face,
which changes nothing about the throw itself. The coin's flight is planned to end on the side drawn.

Without three.js (a browser without the network, a phone without WebGL, the graphics taken away) the dice and the coin
are the 2D pictures of `screens/tools.mjs`; the wheel is always a 2D canvas. A tap skips any animation to its end.
When the phone asks for less motion (`prefers-reduced-motion`) and the Motion setting follows the phone (the
default), the page sets `data-motion="calm"`: the styles stop every other animation, and each tool plays a short one
in its place that lands on its answer (under half a second): the wheel eases a short arc onto the winner, each die
tips from where it lay onto its value, the coin turns over once (or rocks when the side stays), every digit moves
one step, and the names appear one after another. Motion set to Full plays the whole animations on any phone.
Every draw loop stops asking for frames as soon as its picture stands still.

## Code from the library's own apps

- `package/js/core/store.mjs` from Bricks (`apps/library/bricks/package/js/core/store.mjs`), unchanged.
- `package/js/core/i18n.mjs` from Five in a Row, unchanged; `package/js/core/dates.mjs` is the part of Five in a Row's
  `dates.mjs` this app uses.
- `dev/fake-dom.mjs` from Five in a Row, unchanged; `dev/check-page.mjs`, `dev/check-i18n.mjs` and `dev/shots.mjs`
  follow the shape of Five in a Row's scripts of the same names.

No third-party code in the package. `index.html` names one file of Zapli's built-in library shelf by its exact
address, three.js 0.160.0 (`build/three.min.js`, MIT licence, its authors' copyright): Zapli serves that file from the
phone, offline; a browser loads it from that address. Nothing else is loaded.

## Provenance

- Texts in English, Slovak and Czech (`package/js/ui/strings.mjs`), the listing and the help: written for this app.
- The four starter wheels (`package/js/tools/starters.mjs`): written for this app.
- The four colour sets of the wheel and the dice colours: chosen for this app.
- The wheel (bezel, studs, rim, pegs, hub, the light on it, the pointer flap, confetti), the 2D dice and coin, and
  every icon in `index.html`: drawn for this app as canvas code or inline SVG.
- The 3D dice (their shapes, rounding, numbers, pips and engraving), the tray and its glaze, the coin (its star,
  sprig, beads, rim and reeded edge), its dish, and the light around both scenes: made for this app as code, with
  every texture painted on a canvas as the page starts; no images, models or fonts are loaded.
- The motion (the dice throw, the coin's flight, the wheel's run-on and the pointer's spring): written for this app.
- Every sound: synthesised as it plays in `package/js/ui/sound.mjs`; no recordings.
- The app icon (`icons/svg/decide.svg`): drawn for this app.
- `import-samples/`: fictional lists written for this app.
- The listing's screenshots: taken inside Zapli on an Android phone, of the starter wheels and the results drawn in a
  test run; nothing in them describes a real person.
