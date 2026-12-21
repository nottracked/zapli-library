// Where the page gets its puzzles: the puzzle worker (workers/puzzles.mjs), or, where a worker cannot start or does
// not answer, the same generator on the page itself. Both read the word lists from the app's own files. On the page
// the work runs in short slices with a pause between them, so taps never wait long, and the journey's size waits
// while a wheel is being made, so Continue never waits for it.

import { LANGS } from "../core/letters.mjs";
import { parseSteps } from "../core/wordlist.mjs";
import { indexSteps, dailySteps, endlessSteps, journeyInSteps, inSlices } from "./generator.mjs";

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
  let making = 0; // wheels being made on the page
  const idle = []; // the journey's count, waiting for them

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

  // A pause until the page's next turn: through a message channel where there is one, since a chain of timers
  // waits a few milliseconds more at each link.
  let breathe = () => new Promise((resolve) => window.setTimeout(resolve, 0));
  if (typeof window.MessageChannel === "function") {
    const channel = new window.MessageChannel();
    const turns = [];
    channel.port1.onmessage = () => turns.shift()();
    breathe = () =>
      new Promise((resolve) => {
        turns.push(resolve);
        channel.port2.postMessage(0);
      });
  }
  // The count's pause: the next turn, and then for as long as a wheel is being made.
  async function afterWheels() {
    await breathe();
    while (making) await new Promise((resolve) => idle.push(resolve));
  }

  async function onPage(request) {
    const wheel = request.type === "endless" || request.type === "daily";
    if (wheel) making++;
    try {
      return await onPageNow(request);
    } finally {
      if (wheel && --making === 0) idle.splice(0).forEach((resolve) => resolve());
    }
  }

  async function onPageNow(request) {
    const lang = LANGS.includes(request.lang) ? request.lang : "sk";
    if (!local[lang]) {
      local[lang] = pageList(lang)
        .then((r) => {
          if (!r.ok) throw new Error(`word list ${r.status}`);
          return r.text();
        })
        .then((text) => inSlices(listSteps(lang, text), breathe))
        .catch((e) => {
          delete local[lang];
          throw e;
        });
    }
    const index = await local[lang];
    if (request.type === "load") return null;
    if (request.type === "journey") return journeyInSteps(index, request.size, request.known, request.from, afterWheels);
    if (request.type === "endless") {
      const steps = endlessSteps(index, request.size, request.level, request.cursor, request.from);
      const made = await inSlices(steps, breathe);
      if (!made.puzzle) throw new Error("no puzzle");
      return made;
    }
    const puzzle = await inSlices(dailySteps(index, request.day), breathe);
    if (!puzzle) throw new Error("no puzzle");
    return puzzle;
  }

  function* listSteps(lang, text) {
    return yield* indexSteps(lang, yield* parseSteps(text));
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
     * cursor ("grow" only) saves the next wheel walking the journey, and `from` is where the player's growing journey
     * begins (generator.mjs, endlessWheel).
     */
    endless: (lang, size, level, cursor, from) =>
      ask({ type: "endless", lang, size, level, cursor: cursor || null, from: from || 0 }),
    /**
     * How many endless wheels come before a set of letters comes round again: { key, n }; `known` ({ key, n }, kept
     * with the progress) answers at once when its key still fits (generator.mjs, journeyInSteps).
     */
    journey: (lang, size, known, from) =>
      ask({ type: "journey", lang, size, known: known || null, from: from || 0 }, JOURNEY_MS),
  };
}
