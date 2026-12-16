# Word Search: themes, checks and the code

Nothing in `dev/` ships: a phone downloads only `package/`. This folder holds the checks that run without a browser
and the review sheet for each language.

## The themes and hidden messages

The game reads `package/js/data/themes-<lang>.mjs` for English (`en`), Slovak (`sk`) and Czech (`cs`). Each
has:

- `THEMES`: 46 themes, the same ids in the same order in all three languages, each with a name and its words, common
  nouns of 3 to 12 letters, separated by spaces (more than 1,600 theme entries in each language);
- `MESSAGES`: the hidden messages, traditional sayings and short cheers. Once every word of a puzzle is found, the
  squares no word uses spell one of them, read row by row.

The themes and short cheers were written for this game. The sayings are traditional proverbs.
The review sheet compares short words with the other Zapli word games to spot spelling and coverage gaps.
A spelling check only flags candidates for review. For instance, the English words `app`, `email` and `website`
fit the computing theme even though they are absent from the 2000 edition of ENABLE.

**Licence.** The themes and messages (the files in `package/js/data/`) are dedicated to the public domain under
[CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/): to the extent possible under law, their authors
have waived all copyright and related or neighbouring rights to them. Anyone may copy, change and use them, for any
purpose, without asking. The game's code and its other files are under the GNU General Public License, version 3 or
later (`LICENSES/GPL-3.0-or-later.txt`).

**What a word is here:**

- **Common nouns only**, no names of people, places, brands or feasts written with a capital, and no abbreviations.
- **Czech and Slovak words** use the nominative. Prefer the singular (`ryba`), keeping familiar plurals for things
  used in pairs, sets or groups (`lyže`, `karty`) and plural-only nouns (`dveře`, `dvere`).
- **Letters.** Czech and Slovak letters with diacritics are letters of their own. **CH fills one square** as in
  crosswords and Word Wheel (`package/js/core/letters.mjs`). Both `chřest` and `chlieb` fill five squares.
  DZ and DŽ occupy two squares each.
- **English words** avoid the ones spelled differently on the two sides of the Atlantic (colour, centre, theatre), so
  every player finds the spelling they expect.
- No word is part of another word of the same puzzle (CAT and CATERPILLAR never meet): the generator leaves such a pair
  out, so a word can never be found inside another.

**Filler letters.** In puzzles without a hidden message, the remaining squares use letters drawn in proportion to
how often each letter turns up in text or, for Czech, in the themes (`package/js/search/filler.mjs`).

For native-speaker review before each release, `node dev/review-sheet.mjs <file.md> [sk|cs|en]` writes every
theme's words and every message, numbered, to tick. Short words absent from Word Wheel in that language
are marked to check first.

When correcting Slovak entries, keep the old spelling and its replacement in `OLD_SK_WORDS` in
`package/js/main.mjs`. Saved boards keep their original letters and existing collection credit carries over.

## Checks

From the app's folder (`apps/library/word-search/`), with Node 22:

```sh
node dev/check-game.mjs        # themes; every theme at every size, with and without a message; 400 daily puzzles per language
node dev/check-page.mjs        # the page on a stand-in DOM: drags, taps, hints, solving, themes, Undo, daily, all three languages,
                               # the word-language picker and the vibration
node dev/check-i18n.mjs        # English, Slovak and Czech texts complete and alike; How to play starts with 15 seconds
node dev/review-sheet.mjs <file.md> [sk|cs|en]
```

After a change to any file of `package/`, run `zapli library inventory apps/library/word-search --write`.

## The code

- `package/js/core/`: shared by the word games (the same files as Word Wheel's): letters and alphabets, repeatable
  randomness, days and streaks, saved values in Zapli's store with a local copy, and texts in three languages.
- `package/js/search/`: this game. The themes as words and tiles (`themes.mjs`), sizes and directions by level, by
  difficulty and by weekday (`levels.mjs`), the generator (`generator.mjs`), filler letters (`filler.mjs`), the rules of
  play (`puzzle.mjs`) and the texts (`strings.mjs`).
- `package/js/ui/`: the letter grid with its capsules and gestures (`board-view.mjs`) and the month calendar of daily
  puzzles (`calendar-view.mjs`, shared with Word Wheel).
- `package/js/main.mjs`: the page, which wires them together.

A puzzle takes a few milliseconds to make (the slowest of the puzzles checked, a 12 × 12 grid with a hidden message, under 15 ms on a laptop), so
the page makes it itself and needs no worker. Daily puzzles are the same for everyone because the generator takes its
random numbers from the language and the date; a change to the themes or the generator changes the puzzles of days not
yet played.
