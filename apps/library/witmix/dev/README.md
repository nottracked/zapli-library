# Witmix

Open `index.html` to play offline. The page contains the manifest, styles and readable source. Changes to the shared Exit dialog come from `dev/exit-pages.mjs` at the root of the library.

## Provenance

The game modules, scoring, sample data, vocabulary, clues, stories, illustrations, icon design and spoken prompts come from Piptrail, the original project released here as Witmix. The training scripts contain the game rules and generate the puzzles on the device. Illustrations are local SVG and canvas drawings. Programmatic tones provide the sound effects. Speech uses a local voice in the selected language when one is available. The page can show timed text instead. No recordings, third-party speech models, fonts or external scripts are bundled. The page does not record audio.

## Checks

From this app’s folder, run `for file in dev/check-*.mjs; do node "$file" || exit 1; done` with Node 22 or later. These checks load the scripts from the same HTML file that runs on a phone. They exercise the game ratings, the search for a starting level in every game, branching stories, language selection, navigation, pause clock, queued saves, large profiles and Exit. `check-fair.mjs` plays thousands of seeded puzzles to show that no question grades a defensible answer as wrong, that neither the wording nor the place of the right option gives the answer away, and that help has its price: it mounts the memory and listening games on the stand-in DOM of `dom.mjs`, presses Replay, Slow, Step by step, Show clue and the reminders, and checks that each question allows one Replay or Slow and that an answer after help, or to a puzzle reopened after it was shown, earns only the base points, raises no level and sets no record or badge, while a miss still counts. `check-daily.mjs` plays half a year of daily sessions with one game missed two times in three and checks that it comes back often but never leads two sessions in a row, and that the other games of its category still come up. `check-variety.mjs` counts the different puzzles on the first levels, checks that each rule label names what arrives on its level, and opens saved questions and unfinished sets from earlier versions in every game.

On a phone, open a game never played and check that Find my level is chosen. Play a set: each right answer should ask a harder question. Close the app half way and reopen it; the set should continue at the same level. On a played game, Change my level should offer both choices again.

On a phone, start a daily session, skip the guided round and pause. Check that Stay leaves the pause sheet open. Back to games should return to the session card. After a confirmed Exit and relaunch, check that the unfinished game is still in the list. In a story, answer one question and leave before continuing. On return, check that the explanation and prior choice are still there.
