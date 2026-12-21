# Word Wheel: sources, word lists and checks

Nothing in `dev/` ships: a phone downloads only `package/`. This folder holds the sources of the word lists, the
script that builds the lists the game reads, and the checks that run without a browser.

## The word lists

Each language has a file in `package/data/` (`words-cs.txt`, `words-sk.txt` and `words-en.txt`).
The format in `package/js/core/wordlist.mjs` distinguishes two tiers.

- **answer words** (`[answers]`): common words a puzzle may ask for;
- **accepted words** (`[accepted]`): more real words the game accepts as extra words, but never asks for. A word of
  the first tier is not repeated in the second.

All three files hold the words of 3 to 7 letters, what a wheel can hold. `dev/build-lists.mjs` writes them; never edit
them by hand. The next word games can build lists of other lengths from the same sources (`--min`, `--max`).

### Czech and Slovak vocabulary under CC0 1.0

The sources in `dev/cs/` and `dev/sk/` also feed Hidden Word. Files named `answers-*.txt` hold
possible puzzle words. Files named `accepted-*.txt` hold extra guesses, including less familiar terms.
Word Search has its own themes. Its review sheet flags short words missing from Word Wheel.

The spelling and coverage checks compare the vocabulary with reference data.
[The vocabulary review](VOCABULARY.md) gives the samples, method and results. The reference files stay outside
the app and the build.

The Czech and Slovak sources and the two lists built from them are dedicated to the public domain under
[CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/). The game's code is under the GNU
General Public License, version 3 or later (`LICENSES/GPL-3.0-or-later.txt`).

Both languages distinguish accents and count CH as one tile. For example, Czech `chléb` takes four tiles and
Slovak `chlieb` takes five. Czech has 42 tiles including ě, ř and ů. Czech uses the same base-form rules as
Slovak. A noun normally uses the nominative singular (`stůl`), a verb the infinitive without `se` or `si`
(`dělat`), and an adjective the masculine nominative singular (`pěkný`). Familiar sets like `karty` can
count as extra words. Plural-only nouns such as `dveře` can also be answers.

**What a Slovak word is here:**

- **Base forms only**, as a dictionary lists them: nouns in the nominative singular (`ryba`), plural-only nouns in
  the plural (`nohavice`, `dvere`), verbs in the infinitive without `sa` or `si` (`robiť`, `smiať`), adjectives,
  pronouns and numerals in the masculine nominative singular (`pekný`, `môj`, `prvý`), and words that do not change
  (adverbs, prepositions, conjunctions, interjections).
- **Letters.** The letters with diacritics (á, ä, č, ď, é, í, ĺ, ľ, ň, ó, ô, ŕ, š, ť, ú, ý, ž) are letters of their
  own: `kôň` is not `kon`. **CH is one letter and one tile**, as in the Slovak alphabet and in Slovak crosswords,
  which write it in one square: a Slovak word never has a C followed by an H that are two letters, so the spelling
  alone always tells. **DZ and DŽ are two tiles**: they are letters of the alphabet too, but across a prefix they are
  two letters (`pod-zemie`, `od-žiť`), which the spelling alone cannot tell, and two tiles never make a word wrong.
  So the Slovak wheel has 44 possible letters (`package/js/core/letters.mjs`).
- **Left out:** proper nouns (names of people, places, days and feasts written with a capital), abbreviations,
  words with digits or hyphens, vulgar and offensive words, and slang. The answer tier also leaves out words that are
  rare, regional or archaic.
- **Spelling.** The build script refuses capitals and characters outside the alphabet, and prints warnings for a
  person to look at: a caron before e or i, y after a soft consonant, ä after another letter than b, m, p or v, two
  long syllables in a row (the rhythmic rule; loanwords and nouns in -ie are exceptions, which is why these are
  warnings), and a letter three times in a row.

For native-speaker review, run `node dev/review-sheet.mjs <file.md> cs` (or `sk`, the default, or `en`).
The sheet shows the first 30 daily puzzles and a sample of up to 300 extra words with their available meanings.

### English: public-domain sources

- **Accepted words: ENABLE** (Enhanced North American Benchmark Lexicon, the 2000 edition, file `enable1.txt`,
  172,823 words). Its README says: "The ENABLE master word list, WORD.LST, is herewith formally released into the
  Public Domain. Anyone is free to use it or distribute it in any manner they see fit." Read on 2026-11-03 at
  <https://sources.debian.org/src/scowl/6-2/r/enable/README> (the README as the SCOWL sources carry it). The file used
  was downloaded from <https://raw.githubusercontent.com/dolph/dictionary/master/enable1.txt>, SHA-256
  `3f16130220645692ed49c7134e24a18504c2ca55b3c012f7290e3e77c63b1a89`.
- **Answer words: the 3esl list of 12dicts** (release 6.0.2, June 2016, by Alan Beale): about 22,000 words found in
  three dictionaries for learners of English, a core vocabulary. The package's ReadMe says: "The 12dicts lists were
  compiled by Alan Beale. I explicitly release them to the public domain, but request acknowledgment of their use."
  (Its caveat about AGID concerns only the 2of12inf and 2+2+3 lists, which are not used.) Read on 2026-11-03 at
  <https://wordlist.aspell.net/12dicts-readme/> and in `ReadMe.html` of
  <https://downloads.sourceforge.net/wordlist/12dicts-6.0.2.zip> (SHA-256
  `64ac1d35acb66b550c7ebc56e080b62e0bad8f5984d72059dc2e05ac48780e52`); the file used is `American/3esl.txt`, SHA-256
  `eb70e6169534511caff9e06971b3fa71981a83f0355b29532b710ea5a9df253b`. With thanks to Alan Beale for 12dicts.
- **Common words: the 2of5core list of 12dicts** (the same release and public-domain statement), about 4,700 words
  that at least two learners' dictionaries mark as essential; the file used is `Special/2of5core.txt`, SHA-256
  `c89531e451a4841da4452618201d7d6ccb88aafee62fa829fdcdc73ed29bdc62`. The English file lists the answer words it has
  in a third section, `[common]`: they are the hidden words a wheel counts ("Hidden 2 of 6"), so the count stays one a
  player can finish; every other word a wheel makes is a bonus word. In Czech and Slovak,
  every possible answer that fits the wheel but is outside the grid is a hidden word.
- The answer tier is the 3esl words in lower case, of letters a to z only, that ENABLE also has. The accepted tier is
  the rest of ENABLE plus `dev/en/supplement.txt`, a CC0 list of additional guesses such as
  `email`, `online` and `website`. The English downloads are verified by SHA-256 and are not kept here.
- **Left out:** `dev/en/blocked-sha256.txt` drops slurs and swear words from both tiers; `dev/en/not-answers-sha256.txt`
  keeps crude, sexual and grim words, some body parts, abbreviations and short forms, names, rare or odd words a learner
  would not know, and forms of another word that 3esl lists as words of their own (past tenses, plurals, comparatives:
  `had`, `went`, `men`) as extra words but never asks for them, so the answers are base forms, as in Slovak. Both list
  the SHA-256 of each word (lower case, UTF-8), so the files do not spell the words out.
- **Easy start:** the first 500 endless wheels in English ask only for the common words, the core vocabulary of
  learners' dictionaries (`EASY_LEVELS` in `package/js/wheel/generator.mjs`); every real word still counts as an extra
  word. Later endless wheels and the daily wheels ask for any answer word.

### Word meanings: CC0 1.0

After a find, the game can show the word's short meaning, and a tap on a found word in the crossword or the word book
shows it at any time. The game reads meanings from three files:

- `package/data/meanings-en.txt`: every English answer word (and some words that were answer words before), with a
  short meaning in simple English and its everyday Slovak translation, which shows where the game speaks Slovak.
- `package/data/meanings-cs.txt` covers both Czech tiers with short explanations in Czech.
- `package/data/meanings-sk.txt`: every Slovak word of both tiers, with a short meaning in Slovak.

Format: one word a line, a TAB and the meaning, and for English a second TAB and the Slovak translation; lines starting
with `#` are comments. A meaning has at most 80 characters, a translation at most 40. The game reads a language's file
the first time it needs a meaning (`package/js/core/meanings.mjs`). All three files are dedicated to the public domain under
[CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/), like the Czech and Slovak word lists.
`node dev/check-meanings.mjs` checks that every word that needs a meaning has one, that every word with a meaning is in
its list, and the format. Review their accuracy alongside the words before release.

### Building and checking

From the app's folder (`apps/library/word-wheel/`), with Node 22:

```sh
node dev/build-lists.mjs cs                     # writes package/data/words-cs.txt from dev/cs/
node dev/build-lists.mjs sk                     # writes package/data/words-sk.txt from dev/sk/
node dev/build-lists.mjs en --enable <enable1.txt> --esl <3esl.txt> --core <2of5core.txt>
node dev/build-lists.mjs sk --check             # fails when the shipped file is not what the sources build
node dev/check-game.mjs                         # letters, dates, a year of daily wheels, endless wheels, hints
node dev/check-i18n.mjs                         # English, Czech and Slovak texts complete and alike
node dev/check-page.mjs                         # ids the code looks up, the wheel's swipe, taps and corners, the squares' outline
node dev/check-start.mjs                        # the two screens, Back, the start screen's cards and their names, base-forms message
node dev/check-taps.mjs                         # when a tapped word counts by itself, and what the next tap does
node dev/check-meanings.mjs                     # every word that needs a meaning has one, in the right format
node dev/check-vocabulary.mjs                   # shared guesses, targets and selected meanings
node dev/check-paint.mjs                        # the look stays cheap to paint (no noise filter, layers in place)
node dev/review-sheet.mjs <file.md> cs          # the review sheet for a native speaker
node dev/make-grain.mjs                         # writes package/css/grain-light.png and grain-dark.png
node dev/measure-paint.mjs [--pkg <package>]    # what each interaction costs to paint (headless Chrome)
```

After a change to any file of `package/`, run `zapli library inventory apps/library/word-wheel --write`.

## The code

The game is split so that the next word games can reuse its parts:

- `package/js/core/`: shared by word games: letters and alphabets (`letters.mjs`), the word list format
  (`wordlist.mjs`), repeatable randomness (`rng.mjs`), days and streaks (`dates.mjs`), saved values in Zapli's store
  with a local copy (`store.mjs`) and texts in three languages (`i18n.mjs`).
- `package/js/wheel/`: this game: the generator (`generator.mjs`) and the crossword layout (`layout.mjs`), the state
  of a puzzle (`puzzle.mjs`), the word made by tapping letters and when it counts by itself (`taps.mjs`), the puzzle
  source (`source.mjs`) and the texts (`strings.mjs`).
- `package/js/ui/`: views: the wheel, the crossword, a month calendar for daily puzzles, the two screens and the phone's
  Back (`screens.mjs`) and what the start screen's cards say (`start-model.mjs`).
- `package/js/wheel/refusal.mjs`: what the game says to a word its list does not have.
- `package/workers/puzzles.mjs`: reads a word list once and makes puzzles, and works out the journey's size, off the
  page's thread.

Daily wheels are the same for every player because the generator takes its random numbers from the language and the
date (`rng.mjs`); a new word list changes the wheels of days not yet played.

## The look and what it costs to paint

Inside an app, a phone's web view paints the tiles that changed while the frame it is about to show waits for them,
so a large or richly painted area that has to be drawn again costs that frame; a computer hides it. One repaint of a
large, richly shadowed layer (all five letters of the wheel, about 35 ms on a mid-range phone) makes the frame late,
and while an animation keeps drawing, every frame after it stays one frame late too, because the screen's queue of
frames never empties. These rules keep the look and its cost apart:

- **The page's light and grain are painted with the page.** `body::before` draws them under the screens, positioned
  absolute, without a layer of its own: as a fixed layer it made the phone blend two more full screens of pixels in
  every frame (the light's layer and the one the screens' content then needed above it), about 1.7 ms of the graphics
  chip a frame. The page itself is not painted again during play, because what changes has its own layer (below).
  The grain is a picture of 128 × 128 pixels, shown at 64 CSS pixels and repeated: `dev/make-grain.mjs` makes it from
  the fractal noise of SVG's feTurbulence (the reference code of the SVG 1.1 specification, the same base frequency
  and octaves the page used to work out at paint time), so a phone draws it from its image cache.
- **What changes during play has a small layer of its own**: the count, the clock and the line of found words, the
  crossword, the word line and each letter tile on it, the swipe's trail, each corner button and each letter of the
  wheel. A timer tick, a letter or a find repaints that layer only, never the page, the wheel or the cards under it.
  A found word's squares are layers of their own from when its letters set off until a moment after the last has
  landed (`.cell.fresh`, set by `js/ui/grid-view.mjs`): their glow, the landing's flip and its ring paint those squares
  alone, and the crossword is painted again once, when they rejoin it, rather than at every landing and at the end of
  every flip.
- **A letter changes by transform and opacity only.** Its lit copper face is `.tile::after`, a second small layer with
  its own copy of the letter (`data-l`, set by `js/ui/wheel-view.mjs`), which fades in over the stone. Choosing,
  lighting and fading a letter never changes a colour, a border or a shadow, so making a word repaints nothing on the
  wheel. Layers stay for the whole game: a layer made for a short animation has to be painted when it appears, and the
  one under it again when it goes. The round buttons change colour at once rather than over 140 ms, and the count's
  jump moves it without a colour flash, for the same reason. Halfway through a fade the lit face's dark letter and the
  stone's light one would be about as light as what is around them and the letter would vanish for a moment, so the
  fades of a tried or lingering word skip those opacities in one frame.
- **An empty square is a flat fill and a sharp outline.** It is an almost clear square in a 2 px amber ring, drawn as
  an inset box shadow without blur; a hint's square is the same with the accent colour's ring. A blurred shadow inside
  every empty square was the dearest thing the crossword painted, and the crossword's layer is painted again whenever a
  found word rejoins it. The ring stands out from the board by 3:1 or more in the light and dark looks wherever the
  crossword sits on the page (`dev/check-page.mjs` works it out from the style sheet). Only a square waiting for its
  flying letter keeps a soft glow, gold and brighter than the ring, on its own layer while it waits.
- **No filter on what play shows.** Glows and shadows that a filter drew (the bulb's filament, the jar's shadow and its
  light, the sparks) are drawn as strokes, box shadows of simple shapes or part of the picture. Only the start
  screen's pictures, painted once when it shows, keep theirs. Animations move transform and opacity. The burst's rays
  behind a found word are drawn once on a canvas of 512 × 512 pixels that the animation grows and turns; as shapes
  they were painted at their full size, several million pixels, for every find.

`dev/measure-paint.mjs` measures it: headless Chrome with GPU rasterization off and one raster thread, the phone's
size (412 × 915 at device scale 2.625), touch input, and every changed tile drawn whole (as a phone's web view was
measured to do), with a trace of each interaction: a text change every frame on the start screen and on the play
screen, the timer on an idle play screen, a swipe, a found word, the solved crossword's finish, the pulsing Next wheel
and a new wheel's title. It prints the raster time a frame (tiles drawn on the processor), the worst single update,
the tiles drawn and the main thread's paint and layer work; `--off grain,shadow,filter,bg` ranks what costs most,
`--layers` lists the layers and their memory and `--by-layer` names the layers that took the time. A phone's core is
several times slower than a computer's, so a small repaint should stay well under 2 ms here and a swipe's frames under
about 3 ms. `dev/check-paint.mjs` keeps these rules without a browser.

The numbers that count come from a phone: inside the app, frame times from the phone's own frame statistics (the
median frame, the slowest tenth and the share of frames late by more than one frame) while letters are tapped, the
wheel is swiped and words are found. A desktop browser or an emulator draws on a fast computer and hides all of this.

## The screens

- **The start screen** is where the game opens. At the top, the game's name and the word language; each language keeps
  its own journey and its own daily wheels, so changing it changes both cards. Each card carries the name of its way to
  play on a raised plate with a drawn icon: **Endless journey** (copper, an infinity sign, with the line "Wheel after
  wheel" under it) and **Daily wheel** (gold, a sun, with no line: the date follows it). The plates are painted once
  with the start screen, and every colour of a plate keeps its text at 4.5:1 or more in the light and dark looks and in
  high contrast, where the plates are flat with an outline (`dev/check-start.mjs` works the ratios out from the style
  sheet). The journey's card is named by the mode first ("Endless journey. Continue: Wheel 39 of 377. …"), the daily
  card by its name and the date. Under its plate the journey's card shows **Continue**: the endless wheel the language is
  on ("Wheel 39 of 377"), how far it is played, the time played when the timer is on, and a line filled to the
  journey's share. The daily card shows the date, whether it is played, the streak, the last seven days, **Play today**
  and **Earlier days** (the calendar). Below them: Word book, Statistics, Help, Settings and Exit (Exit only inside
  Zapli).
- **The play screen** only plays: one row with the back arrow, the wheel's name ("Wheel 39", "Today · 21 December"),
  the words found and the timer, with a thin line of one segment per crossword word under it; the crossword; one
  line for the word being made and the messages, which becomes **Next wheel** once the crossword is solved; the wheel
  with delete and the tick at its top corners, right under the word, Hint and the jar at its bottom corners, and
  shuffle in its middle. Only the round buttons and their labels take touches, and the page keeps the disc clear of
  them, so a swipe that ends on one never presses it and a touch on one never starts a word.
- **Back.** Entering the play screen adds one entry to the page's history, in the tap that enters it; Back and the back
  arrow return to the start screen, where the wheel's state, the word being made included, is kept and the timer
  stops. The start screen keeps no entry, so Back there leaves to Zapli, which asks first. A page Zapli loads again on
  the play screen (the phone turned) stays there, and its next tap puts the start screen back under it
  (`js/ui/screens.mjs`).
- **The base-forms sentence** ("Only base forms count: stôl, not stoly.") follows the first word in a wheel that the
  Czech or Slovak list does not have; later ones in the same wheel get the short message. The wheel keeps this as
  `told` in its saved state, so a page loaded again does not repeat it. How to play keeps the full explanation.

## The journey's size

The endless journey has no last wheel, but it has a size: how many wheels come before a set of letters comes round
again, for the language and the wheel-size setting. `journeySize` in `package/js/wheel/generator.mjs` walks the
journey with the same rules that make the wheels. The worker walks it in short steps between puzzles, so the first
puzzle never waits; the start screen shows "Wheel 39" until the size is known, then "Wheel 39 of N", and past N the
wheel's number alone and which round of letters it is on. The size is kept with the progress (`journey`) under a key
made of the word list's fingerprint, the setting and the journey's rules, so a new list or setting works it out again.

A **fixed size** takes place `level` of its order, and a seed that makes no grid passes the wheel on 37 places, as it
always did.

With **Growing**, wheels 1 to 10 have 5 letters and 11 to 30 have 6, and wheels 1 to 31 are made exactly as the game
always made them, retries included. From wheel 31 the pattern 7, 6, 7, 7, 6, 7, 5 repeats, and from wheel 32 each
size takes the next free seed of its order, going on after the places wheels 1 to 31 started from (5 letters at place
10, 6 at 30, 7 at 31):

- On the first pass through an order it passes over the places wheels 1 to 31 took and, for English, every seed whose
  letters a wheel of the easy part (the first 500 wheels, which use the easy order) already used.
- Whether a seed makes a grid depends on the seed alone (a salt of the language, the size and its letters, up to 24
  tries): a seed that makes none is passed over for good, and a seed always makes the same puzzle.
- Only when an order is used up do its letters come round again (round 2); N is the wheel before that.
- `progress-<lang>` keeps a `cursor`: where each order's pass stands for the next wheel, sealed with the list's
  fingerprint and a checksum. It only saves walking the journey from wheel 32; a missing or wrong one gives the same
  wheels.

`node dev/check-game.mjs` prints the sizes and the time of the growing walk, and checks: wheels 1 to 31 and the fixed
sizes are the ones the released game made; every wheel up to N + 1 made from the cursor of the wheel before, the same
as from a rebuilt, a wrong and another index's cursor; no set of letters repeats within N and wheel N + 1 repeats one;
the growing N is larger than the fixed 7-letter one. From today's lists:

| Language | Growing | 5 letters | 6 letters | 7 letters |
| -------- | ------: | --------: | --------: | --------: |
| Slovak   |     730 |       126 |       129 |       400 |
| Czech    |     700 |       107 |        93 |       383 |
| English  |   3,551 |       316 |       136 |       502 |
