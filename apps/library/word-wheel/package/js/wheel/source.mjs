// Where the page gets its puzzles: the puzzle worker (workers/puzzles.mjs), or, where a worker cannot start or does
// not answer, the same generator on the page itself. Both read the word lists from the app's own files.

import { LANGS } from "../core/letters.mjs";
import { parseWordList } from "../core/wordlist.mjs";
import { buildIndex, dailyPuzzle, endlessWheel, journeyInSteps } from "./generator.mjs";

const ANSWER_MS = 20000;
// The journey's size may take a while on a phone: the worker walks it in steps between puzzles.
const JOURNEY_MS = 180000;

function pageList(lang) {
  // Relative to the page (index.html), named in full like the worker's.
  if (lang === "cs") return fetch("data/words-cs.txt");
  if (lang === "sk") return fetch("data/words-sk.txt");
  return fetch("data/words-en.txt");
}

export function createSource() {
  let worker = null;
  let failed = false;
  let nextId = 1;
  const waiting = new Map();
  const local = {};

  try {
    worker = new Worker(new URL("../../workers/puzzles.mjs", import.meta.url), { type: "module" });
    worker.onmessage = (event) => {
      const msg = event.data || {};
      const w = waiting.get(msg.id);
      if (!w) return;
      waiting.delete(msg.id);
      window.clearTimeout(w.timer);
      if (msg.ok) w.resolve(msg.result);
      else w.reject(new Error(msg.error));
    };
    worker.onerror = (event) => {
      if (event && typeof event.preventDefault === "function") event.preventDefault();
      giveUp();
    };
  } catch (e) {
    failed = true;
  }

  // The worker failed: every request still waiting is answered on the page instead.
  function giveUp() {
    if (failed) return;
    failed = true;
    if (worker) worker.terminate();
    worker = null;
    for (const [id, w] of waiting) {
      waiting.delete(id);
      window.clearTimeout(w.timer);
      onPage(w.request).then(w.resolve, w.reject);
    }
  }

  async function onPage(request) {
    const lang = LANGS.includes(request.lang) ? request.lang : "sk";
    if (!local[lang]) {
      local[lang] = pageList(lang)
        .then((r) => {
          if (!r.ok) throw new Error(`word list ${r.status}`);
          return r.text();
        })
        .then((text) => buildIndex(lang, parseWordList(text)))
        .catch((e) => {
          delete local[lang];
          throw e;
        });
    }
    const index = await local[lang];
    if (request.type === "load") return null;
    if (request.type === "journey") return journeyInSteps(index, request.size, request.known);
    if (request.type === "endless") {
      const made = endlessWheel(index, request.size, request.level, request.cursor);
      if (!made.puzzle) throw new Error("no puzzle");
      return made;
    }
    const puzzle = dailyPuzzle(index, request.day);
    if (!puzzle) throw new Error("no puzzle");
    return puzzle;
  }

  function ask(request, ms = ANSWER_MS) {
    if (failed || !worker) return onPage(request);
    return new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = window.setTimeout(() => {
        if (waiting.delete(id)) onPage(request).then(resolve, reject);
      }, ms);
      waiting.set(id, { resolve, reject, timer, request });
      worker.postMessage({ ...request, id });
    });
  }

  return {
    /** Starts reading a language's list in the background. */
    preload: (lang) => ask({ type: "load", lang }).catch(() => null),
    daily: (lang, day) => ask({ type: "daily", lang, day }),
    /**
     * Endless wheel `level` under a wheel-size setting ("grow", or 5, 6 or 7 letters): { puzzle, cursor }, where the
     * cursor ("grow" only) saves the next wheel walking the journey (generator.mjs, endlessWheel).
     */
    endless: (lang, size, level, cursor) => ask({ type: "endless", lang, size, level, cursor: cursor || null }),
    /**
     * How many endless wheels come before a set of letters comes round again: { key, n }; `known` ({ key, n }, kept
     * with the progress) answers at once when its key still fits (generator.mjs, journeyInSteps).
     */
    journey: (lang, size, known) => ask({ type: "journey", lang, size, known: known || null }, JOURNEY_MS),
  };
}
