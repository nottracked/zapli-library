// The puzzle worker: reads a language's word list from the app's own files once, then makes the puzzles the page
// asks for, so the page never waits on the list or the crossword layout. Messages:
//   page -> worker  { id, type: "daily", lang, day } | { id, type: "endless", lang, size, level, cursor, from }
//                   | { id, type: "journey", lang, size, known, from } | { id, type: "load", lang }
//   worker -> page  { id, ok: true, result } | { id, ok: false, error }, where result is a daily puzzle, an endless
//                   wheel's { puzzle, cursor } or the journey's { key, n }
// `size` is the wheel-size setting: "grow", or 5, 6 or 7 letters; `from`, where the player's growing journey begins.
// The journey is walked in short slices with pauses, so puzzles asked for meanwhile are answered between them.

import { LANGS } from "../js/core/letters.mjs";
import { parseWordList } from "../js/core/wordlist.mjs";
import { buildIndex, dailyPuzzle, endlessWheel, journeyInSteps } from "../js/wheel/generator.mjs";

const loading = {};

function fetchList(lang) {
  // Each list is named in full, so the package's code shows exactly which of its own files it reads.
  if (lang === "cs") return fetch("../data/words-cs.txt");
  if (lang === "sk") return fetch("../data/words-sk.txt");
  return fetch("../data/words-en.txt");
}

function load(lang) {
  if (!loading[lang]) {
    loading[lang] = fetchList(lang)
      .then((response) => {
        if (!response.ok) throw new Error(`word list ${response.status}`);
        return response.text();
      })
      .then((text) => buildIndex(lang, parseWordList(text)))
      .catch((e) => {
        delete loading[lang];
        throw e;
      });
  }
  return loading[lang];
}

self.onmessage = async (event) => {
  const msg = event.data || {};
  const lang = LANGS.includes(msg.lang) ? msg.lang : "sk";
  try {
    const index = await load(lang);
    let result = null;
    if (msg.type === "daily") result = dailyPuzzle(index, msg.day);
    else if (msg.type === "endless") {
      result = endlessWheel(index, msg.size, msg.level, msg.cursor, msg.from || 0);
      if (!result.puzzle) result = null;
    } else if (msg.type === "journey") result = await journeyInSteps(index, msg.size, msg.known, msg.from || 0);
    if (msg.type !== "load" && !result) throw new Error("no puzzle");
    self.postMessage({ id: msg.id, ok: true, result });
  } catch (e) {
    self.postMessage({ id: msg.id, ok: false, error: String((e && e.message) || e) });
  }
};
