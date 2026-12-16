# Word game vocabulary review

## What the games accept

For each game and language, we ranked lowercase dictionary forms by frequency and kept those that fit the game's
alphabet and tile count. Word Wheel takes 3–7 tiles and Hidden Word takes 4–7. Czech and Slovak count CH as one
tile. The two games therefore have different samples. Each result in the table counts distinct words out of 1,000.

| Game | Language | First 1,000 accepted at 5ab4b34 | First 1,000 accepted now | Of these, possible targets | Next 1,000 accepted now |
| --- | --- | ---: | ---: | ---: | ---: |
| Word Wheel | Slovak | 827 | 996 | 813 | 770 |
| Hidden Word | Slovak | 808 | 997 | 794 | 715 |
| Word Wheel | Czech | — | 997 | 898 | 652 |
| Hidden Word | Czech | — | 997 | 903 | 583 |
| Word Wheel | English | 995 | 998 | 981 | 981 |
| Hidden Word | English | 996 | 999 | 964 | 984 |

A valid guess can be an optional word. A possible target belongs to the pool from which the game picks required
words. Individual puzzles also have constraints on their letters and layout.

We used the first 1,000 entries to find gaps and reviewed the next 1,000 to see how quickly coverage falls.
These figures describe the reviewed samples. The sources differ in size and subject matter. The results cannot
tell us what percentage of all spoken words or players' guesses will work. For example, a dictionary can contain
the verb `byť` while a player tries `boli`. Hidden Word can now suggest the infinitive without charging a guess.

## What changed

- Added common omissions such as Slovak `prípad`, `pohľad` and `získať`, as well as newer English words like
  `email`, `online` and `website`. English extras stay optional. Removed some rare, inflected and
  unsuitable English words from the target pool while keeping them available as guesses.
- Corrected Slovak spellings such as `perón` and `sliepka`. Checked selected definitions against their intended
  senses, including `nit` (a rivet) and `niť` (thread). Fixed Slovak translations attached to English entries,
  including `knit` → `pliesť` and `rapids` → `pereje`.
- Word Wheel has a definition for each of its 6,146 Slovak and 3,698 Czech entries and for every possible
  English target. It has 9,552 English definitions in total. Many optional English guesses have no definition.
  The automated checks cover every entry for list integrity and required fields. Only a sample of meanings
  has been checked for accuracy. The review sheets allow further native-speaker review.
- Word Search uses its own themes and allows longer words. Its 46 Czech themes have 1,765 entries and 58
  hidden messages. All Czech and English theme words of wheel length occur in Word Wheel. Seven Slovak
  plurals are specific to those themes. For `rezance`, `pirohy`, `lyže`, `karty`, `kvapky`, `pančuchy` and
  `hobliny`, Word Wheel accepts the singulars `rezanec`, `piroh`, `lyža`, `karta`, `kvapka`, `pančucha` and
  `hoblina`.

### Remaining gaps in the first 1,000

| Language | Word Wheel | Hidden Word |
| --- | --- | --- |
| Slovak | táto, toto, the, min | táto, toto, vražda |
| Czech | ustále, čtyřpól, spline | ustále, čtyřpól, spline |
| English | lol, fyi | isda |

The sample includes inflections, abbreviations, foreign words and technical terms. We kept the base-form
rule for `táto` and `toto` and left `vražda` out of the family word list. We left the remaining entries out
pending a reason to include them in everyday play.

## Reproducing the checks

Run with Node 22 from the Word Wheel folder. The first two commands work offline with the files in the library.

```sh
node dev/check-meanings.mjs
node dev/check-vocabulary.mjs
node dev/check-vocabulary.mjs path/to/review-data
```

For the last command, place the following three inputs in the review folder. The dictionaries and corpora
are review aids only. Neither the app nor the word-list builders download or bundle them.

- `sk.lem` contains the first 300,000 decompressed lines of the [Slovak National Corpus](https://korpus.sk/en/frequency-lists-of-lemmata-word-forms-and-parts-of-speech-from-the-publicly-available-snc-corpora/)
  [prim-11.0-public-all lemma list](https://korpus.juls.savba.sk/files/prim-11.0/prim-11.0-public-all-lemma_frequency.txt.bz2).
  The compressed file has SHA-256 `b6d659e580ab0bef43451337baac81b0718f6a72a6a5b567da2f2478097a524d`.
- `cs.conllu` is the [UD Czech CAC](https://universaldependencies.org/treebanks/cs_cac/index.html)
  [r2.15 training split](https://raw.githubusercontent.com/UniversalDependencies/UD_Czech-CAC/r2.15/cs_cac-ud-train.conllu)
  with SHA-256 `e563aa056f9caf89969e135538e197d2937fcd7d97c1322b4c1a105c84d24de0`.
- `en.conllu` is the [UD English EWT](https://universaldependencies.org/treebanks/en_ewt/index.html)
  [r2.15 training split](https://raw.githubusercontent.com/UniversalDependencies/UD_English-EWT/r2.15/en_ewt-ud-train.conllu)
  with SHA-256 `a049fc40822e21593ff89ccd0a4b081443f09fae71b61f813c624aa598f6c566`.

For Universal Dependencies we skip tokens tagged PROPN, SYM, X or PUNCT and count the remaining occurrences
of each lowercase lemma. For Slovak we use the published counts. File order breaks ties. We used the same
samples to check the earlier lists at commit `5ab4b34`. Czech was added after that commit.

Further spot checks used [LibreOffice dictionaries](https://github.com/LibreOffice/dictionaries),
[Slovak dictionaries](https://slovnik.juls.savba.sk/) and
[FrequencyWords](https://github.com/hermitdave/FrequencyWords). A spelling flag alone does not determine
whether a word belongs in the game.
