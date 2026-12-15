# Units: development notes

Units ships as one file, `index.html`, so Zapli can carry it built in and it opens in any browser. That file is made
by `dev/build.mjs` from the readable sources in `dev/src/`; edit the sources, never `index.html`, and build again:

```sh
node dev/build.mjs           # writes index.html
node dev/build.mjs --check   # exits 1 when index.html is not what dev/src builds
```

The build puts `dev/src/manifest.json` (the favourite pairs and recent conversions as the app's records, the optional
clipboard, the keys' vibration) into the page's manifest element, `dev/src/css/app.css` into a `<style>` element, and
the modules of `dev/src/js/` into one module script, each module a block of its own in the order they import each
other. Nothing is minified. One file was chosen over a package: the whole app is about 270 KB of readable code and
data, needs no worker, picture or sound file (its pictures are drawn in code), and a single file can ship built in.

## The modules (`dev/src/js/`)

| File                   | What it does                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------ |
| `exact.mjs`            | Exact numbers: BigInt fractions times a power of π; rounding to significant digits; expansions   |
| `units.mjs`            | Every kind and unit: symbol, English, Slovak and Czech names, search words, exact factor, its source    |
| `convert.mjs`          | Converting through the base unit (offsets, inverses), two-part values, reading the keypad's text |
| `format.mjs`           | Numbers as the phone writes them, powers of ten, two-part values, what is being typed            |
| `facts.mjs`            | The line under a pair: "1 ft = 0.3048 m exactly", "°C = (°F − 32) × 5/9"                         |
| `pad.mjs`              | The keypad's input rules, and the one extra key a kind gets where it needs one                   |
| `search.mjs`           | Finding units by name or symbol in all three languages; the note about currencies                     |
| `regions.mjs`          | The phone's region: the pair each kind opens with, the order of the kinds on the start screen    |
| `store.mjs`            | Favourites and recent conversions through `zapli.data`, settings and screens in `zapli.data.kv`  |
| `feedback.mjs`         | The keys' vibration and click, and Copy                                                          |
| `i18n.mjs`             | Every text of the screens in English, Slovak and Czech                                                  |
| `ui.mjs`, `icons.mjs`  | Shared pieces: elements, chips, the message bar with Undo, dialogs; line icons and kind pictures |
| `motion.mjs`           | Digits that roll, the two sides trading places on a swap, small pops; none with reduced motion   |
| `picture.mjs`          | The live picture of the two amounts: thermometer, jug, dial, protractor or tape, on springs      |
| `sample.mjs`           | Made-up favourites and recent conversions for the browser preview and the listing                |
| `screens/home.mjs`     | The start screen: search, the favourite and recent rows, the kinds as tiles                      |
| `screens/convert.mjs`  | One kind as one sentence (from, swap, to), the details and All units buttons, picture, keypad    |
| `screens/sheets.mjs`   | Picking a unit; every unit with its value; the details: exact value, formula, sources, Copy      |
| `screens/settings.mjs` | Digits, powers of ten, number style, everyday units, language, keys, data, how it works, about   |

## How the screens work

- **The start screen** puts the kinds first: the six everyday ones large, with a picture each, in the order the
  phone's region reaches for them (`regions.mjs`), the twelve others smaller below. Favourites and recent
  conversions sit above them as one scrolling row each, only when there are any.
- **A kind** is one sentence: "From" with the typed value and its unit, "To" with the result and its unit, the arrows
  between them. A tap on either unit opens the picker (common units first, a search line); that is the only way to
  change a unit on this screen. "All units" opens every unit of the kind with its value on a sheet of its own, where a
  tap makes that unit the "to" unit. The "i" beside the result opens the exact value, the fraction, the formula and
  the sources. The top bar holds Back and the star only.
- **A kind opens** on the pair last used there, or on the region's everyday pair of that kind, so the most common
  conversions stay one tap from the start screen.
- **The keypad** always has the digits, the decimal mark, Delete and Clear, at least 48 px high. At most one more key
  appears where it applies (`extraKey`): the second part's key for feet and inches and the other two-part units, a
  minus for temperatures and angles (or for a power of ten being typed), "× 10ⁿ" where a kind's units span ten
  trillion times (length, time, data size, energy).
- **The picture** (`picture.mjs`) draws the amount on both units' scales at once, on a canvas, and moves to each new
  value on a spring; it stops drawing as soon as it settles, hides where there is no room (large text, sideways), and
  is skipped by screen readers, since the numbers above it say the same.
- **Motion** is short and never waits: a tap always acts at once. With the phone's "reduce motion" on, values change in
  place and screens switch without sliding.

## Checks

From the app's folder, with Node.js 22:

```sh
node dev/check-logic.mjs   # π, every factor and its source, 23 424 round trips, every SP 811 value, 124 reference
                           # conversions, rounding at the edges, search, the keypad, the regions, saving and reading back
node dev/check-page.mjs    # texts in all three languages, ids, icons, the build, the manifest and the listing; then the
                           # screens rendered in a stand-in browser (dev/stand-in-dom.mjs) and tapped: the kinds first,
                           # one way to change a unit, the keys of each kind, every control named in all three
                           # languages, the details sheet, and five everyday tasks counted in taps
CHROME=<chromium> node dev/shots.mjs --out <dir> [--only a,b] [--film]
                           # screenshots in light, dark, Slovak, 200 % text and sideways; --film adds frame series of
                           # the picture filling, a swap and a kind opening
```

## How the numbers stay exact

Every factor is written in `units.mjs` as decimals and fractions of a few exact constants (the inch is 0.0254 m, the
pound 0.45359237 kg, the US gallon 231 cubic inches, the imperial gallon 4.54609 l, standard gravity 9.80665 m/s², the
International Table calorie 4.1868 J) and kept as a fraction of two BigInts. A value is converted to the kind's base
unit and back out without rounding; only the screen rounds, half away from zero, to the significant digits chosen in
Settings. Whole numbers up to 15 digits are shown whole. Angles and frequencies keep π as a power of its own, so 180°
is exactly π rad; only drawing such a value uses π to 64 decimals, which `check-logic.mjs` works out again with
Machin's formula. Temperatures carry an offset (T = value × f + o in kelvin), fuel use and running pace are inverses
(value in base = f ÷ value), and a two-part value (5 ft 11 in) is one value of its first unit split for showing.

## Where each factor comes from

Each unit names its source (`src`), shown on the exact-value sheet. Where NIST SP 811 Appendix B.8 prints a factor,
the unit holds the printed value and the unit it converts to (`nist`), and whether the publication marks it exact
(`x`); `check-logic.mjs` checks every one of those 77 against our exact factor, to the printed digits, and exactly where
SP 811 marks it exact.

| Source key | Source                                                                          | Used for                                                                                                                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sp811`    | NIST Special Publication 811 (2008), Appendix B.8 (US government work)          | The inch, foot, yard, mile, nautical mile, pound, ounce, grain, carat, US and imperial liquid measures, US spoons and cup, °F and °R, speed, energy, power, pressure, angle, force and torque units with a printed factor |
| `si`       | SI Brochure, 9th edition (2019): SI units, prefixes, units accepted with the SI | Metric prefixes, the litre, tonne, hectare, minute, hour, day, the astronomical unit, the electronvolt, the radian, the speed of light                                                                                    |
| `iec`      | IEC 80000-13 binary prefixes as listed by NIST                                  | KiB, MiB, GiB, TiB, PiB and their rates; the bit and the byte                                                                                                                                                             |
| `hb44`     | NIST Handbook 44, Appendix C                                                    | The acre (43 560 square feet)                                                                                                                                                                                             |
| `uk`       | UK Weights and Measures Act 1985, Schedule 1                                    | The imperial quart and pint (from the gallon), the stone (14 pounds), the imperial teaspoon, tablespoon and cup (from the pint)                                                                                           |
| `fda`      | US 21 CFR 101.9(b)(5)(viii)                                                     | The 240 ml cup of US nutrition labels                                                                                                                                                                                     |
| `iau`      | IAU resolutions                                                                 | The light-year (the speed of light times a Julian year of 365.25 days), the parsec (648 000/π au)                                                                                                                         |
| `greg`     | The Gregorian calendar                                                          | The average year (365.2425 days) and month (a twelfth of it)                                                                                                                                                              |
| `cook`     | Kitchen measures in common use                                                  | The metric teaspoon (5 ml), dessert spoon (10 ml), tablespoon (15 ml) and cup (250 ml), the Australian tablespoon (20 ml), the Japanese cup (200 ml)                                                                      |
| `def`      | The exact units a unit is made of                                               | Two-part values, square and cubic units, per-hour units, fuel use, pace, the week, the quintal                                                                                                                            |

Two conventions worth knowing: the millimetre and inch of mercury are the conventional ones (13 595.1 kg/m³ under
standard gravity) and the centimetre and inch of water use 1 000 kg/m³, as SP 811 does; the food kilocalorie is the
thermochemical one (4.184 kJ), as food labels use, and the International Table calorie is listed beside it.

## Provenance

- **The unit table** (`units.mjs`): written for this app. The factors are facts taken from the public sources above;
  the English, Slovak and Czech names and the search words are our own words.
- **The texts** (`i18n.mjs`): written for this app, in English, Slovak and Czech.
- **The icons** (`icons.mjs`): the category icons, the pictures of the six everyday kinds and the swap, star, copy,
  search, more, list, plus and minus icons were drawn for this app; back, close, check, settings, backspace, the
  chevrons, history, info, keypad and coin come from Split the bill's `icons.mjs` in this library. The app icon
  (`icons/svg/units.svg` in the library) was drawn for this app.
- **The live picture and the motion** (`picture.mjs`, `motion.mjs`): written for this app; the picture is drawn with
  the browser's canvas, no library.
- **The key click** (`feedback.mjs`): made on the spot with Web Audio; no sound file.
- **The sample data** (`sample.mjs`, the listing's `sampleData`): made up for this app; it describes nobody.
- **Code from the library's own apps**: `dev/build.mjs` is Split the bill's build script as it is; `ui.mjs`,
  `i18n.mjs`'s translator, `app.mjs`'s routes and Back, `store.mjs`'s record and key-value pattern and the base of
  `app.css` (buttons, chips, message bar, dialogs) are adapted from Split the bill; the vibration pattern in
  `feedback.mjs` follows Bubbles; `dev/shots.mjs` is adapted from Decide's screenshot script; `dev/stand-in-dom.mjs`
  was written for this app, after the stand-in browsers other apps here use for their page checks. No third-party
  code.
