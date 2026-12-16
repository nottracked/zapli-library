# Split the bill: development notes

Split the bill ships as one file, `index.html`, so Zapli can carry it built in and it opens in any browser. That
file is made by `dev/build.mjs` from the readable sources in `dev/src/`; edit the sources, never `index.html`, and
build again:

```sh
node dev/build.mjs           # writes index.html
node dev/build.mjs --check   # exits 1 when index.html is not what dev/src builds
```

The build puts `dev/src/manifest.json` (the saved bills and remembered names as the app's records, the share
permission) into the page's manifest element, `dev/src/css/app.css` into a `<style>` element, and the modules of
`dev/src/js/` into one module script, each module a block of its own in the order they import each other. Nothing
is minified.

## The modules (`dev/src/js/`)

| File                   | What it does                                                                              |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| `app.mjs`              | Start-up, the language and number style, the hash routes and Back                         |
| `bill.mjs`             | The money maths in whole minor units: tax, service, tip, rounding, the four ways to split |
| `pad.mjs`              | The number pad's rules and reading what was typed exactly                                 |
| `draft.mjs`            | The bill on the screen, reading it into the maths, saved bills as records                 |
| `regions.mjs`          | First settings from the phone's region: currency, tip buttons, tip, rounding              |
| `format.mjs`           | Money, percentages and dates as the phone writes them                                     |
| `fit.mjs`              | Big amounts scaled down to fit their line at any text size, on every screen               |
| `summary.mjs`          | The text a bill is shared as                                                              |
| `store.mjs`            | Saved bills and names through `zapli.data`, settings and the bill in `zapli.data.kv`      |
| `i18n.mjs`             | Every text in English, Czech and Slovak                                                   |
| `ui.mjs`, `icons.mjs`  | Shared pieces: elements, chips, the message bar with Undo, dialogs; the line icons        |
| `receipt.mjs`          | The bill's picture: people's tokens, the strips a bill tears into, the receipt's lines    |
| `motion.mjs`           | Rolling digits, pieces gliding to their new place, entrances, a tap that ends them all    |
| `sound.mjs`            | Key clicks, the paper tear, the coin, made with Web Audio; the Settings switch            |
| `haptics.mjs`          | A light buzz on the pad's keys and the tear, through the phone's haptics; its switch      |
| `sample.mjs`           | Made-up bills and names for the browser preview and the listing                           |
| `screens/calc.mjs`     | The bill screen: amount, tip, people, rounding, the split, who owes what, tax, the pad    |
| `screens/actions.mjs`  | Saving and sharing a bill, the currency picker                                            |
| `screens/table.mjs`    | Who owes what, big, to show the table                                                     |
| `screens/history.mjs`  | Saved bills by month and one saved bill                                                   |
| `screens/settings.mjs` | Tip buttons, currency, number style, names, language, the version line                    |

## Checks

From the app's folder, with Node.js 22:

```sh
node dev/check-logic.mjs        # money maths (4000 random bills among the cases), pad, regions, formats, store, fitting
node dev/check-page.mjs         # texts in all three languages, ids, names of controls, the build, the manifest, the listing
node dev/check-pad.mjs          # the bill screen on a stand-in page: the pad's line follows every key, in every field
node dev/check-motion.mjs       # motion and sound on a stand-in page (fake-dom.mjs), names of every control in all three languages
node dev/make-sample-data.mjs   # prints the listing's sampleData
CHROME=<chromium> node dev/shots.mjs --out <dir> [--films] [--only a,b]   # screenshots, or filmstrips of the motion
```

`shots.mjs` drives a headless Chromium over the DevTools protocol (Node 22, no packages) and closes it when done;
with `--films` it slows the page's animations ten times and takes a frame at each moment of the tear, the tip, the
cents, a person added, the table card, the history and the stamp. The listing's screenshots are taken inside Zapli on
an Android phone, of a made-up bill.

## Motion

Every redraw is final at once: the maths decides each amount, the screen shows it, and `motion.mjs` only animates
the way from what was shown before. Pieces that move carry a key (`data-flip`): drawn again somewhere else they glide
there, drawn for the first time they play their entrance (`data-enter`: the receipt's lines print, the tip's strip is
fed in, the strips tear off and slide to their owners, tokens pop, cents drop, rows rise, receipts are dealt, a stamp
is pressed). A finger down anywhere ends every running animation at its end. With "reduce motion" nothing moves,
and without the Web Animations API the screens are simply drawn. No animation repeats for ever and nothing draws
frame by frame.

Moving pieces stay cheap to draw: the paper's torn edges and the strips' shadows are part of their own backgrounds
(no masks, no filters), moves replace a piece's transform unless it has one of its own (so the phone's compositor
plays them), and `settle` reads every place before it starts any animation.

## Opening

`index.html` carries a first screen of its own (the app's name over an empty receipt), so the page is never blank
while its code starts. Start-up reads only the settings and the bill on the screen, draws the bill at once without
its entrances, and lets the saved bills and names arrive after. The page marks `stb:start`, `stb:store`, `stb:bill`,
`stb:painted` and `stb:ready` in its timeline (`performance.getEntriesByType("mark")`) for measuring on a phone.

## Provenance

Everything the app shows is drawn for it, in its own code: the paper, printer, strips, tokens, coins and stamp in CSS,
the money picture of the table card and the empty pile in inline SVG, the motion with the Web Animations API and CSS,
and every sound made while the app runs with Web Audio oscillators and filtered noise. It loads no library (none of
the built-in shelf's either), no font, picture or sound file, and nothing from the network.

The money maths keeps every amount as a whole number of minor units and every percentage in thousandths of a
percent; divisions are exact (BigInt) and round half up. Whatever cannot be divided evenly goes one smallest coin at
a time to the people whose share was cut the most, so the parts always add up to the total, and the screen says who
pays the extra coin.
