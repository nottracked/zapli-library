// Makes Word Wheel puzzles from a word list: a wheel of five to seven letters that spell at least one long word, the
// words a puzzle asks for (from the list's answer tier) laid out as a small crossword, and every other real word the
// wheel can make (both tiers), which the game counts as extra words. Of those, the common ones (answer tier) are the
// wheel's hidden words, which the game counts ("hidden 2 of 6"); the rarer ones (accepted tier) are bonus words.
//
// Everything here is repeatable: a daily puzzle depends only on the language, the date and the word list, and an
// endless puzzle only on the language, the wheel-size setting, its number and the word list. The page's worker and the
// checks in dev/ run this same module, and so does the page itself where the worker cannot start.
//
// What takes a while on a phone (the index of a word list, the growing journey's walk, a wheel made without its
// cursor, the journey's size) is written as steps: generator functions that yield between small units of work (a
// few words, one try at a grid). `finish` runs steps at once, as the worker and the checks do; `inSlices` runs them a
// slice at a time and pauses between slices, so a page that makes its own wheels stays free for taps.

import { ALPHABETS, VOWELS, tiles as tilesOf, tileIndex } from "../core/letters.mjs";
import { rngFor, pick, shuffled } from "../core/rng.mjs";
import { dayNumber } from "../core/dates.mjs";
import { layoutWords, gridIsSound } from "./layout.mjs";

/** Wheel sizes the game offers (letters on the wheel). */
export const SIZES = [5, 6, 7];

/** The shortest word that counts. */
export const MIN_LENGTH = 3;

/** The size of the daily wheel. */
export const DAILY_SIZE = 7;

/**
 * What makes a wheel good enough, by its size: at least `candidates` answer words the wheel can make (the long word
 * included), and a grid of at least `minGrid` and at most `maxGrid` words, of which at most `maxShort` have three
 * letters. A grid is at most `maxSide` cells wide and tall.
 */
export const RULES = {
  5: { candidates: 5, minGrid: 4, maxGrid: 6, maxShort: 3, maxSide: 8 },
  6: { candidates: 6, minGrid: 5, maxGrid: 7, maxShort: 3, maxSide: 9 },
  7: { candidates: 7, minGrid: 5, maxGrid: 9, maxShort: 4, maxSide: 10 },
};

const LAYOUT_TRIES = 10;
const PICK_TRIES = 6;
const SEED_TRIES = 24;

function finish(steps) {
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}

/** How long a slice of steps runs before `inSlices` pauses, in ms. */
export const SLICE_MS = 5;

/** Runs steps a slice of about `budget` ms at a time, with `await pause()` between slices; resolves to their result. */
export async function inSlices(steps, pause, budget = SLICE_MS) {
  let from = performance.now();
  let r = steps.next();
  while (!r.done) {
    if (performance.now() - from >= budget) {
      await pause();
      from = performance.now();
    }
    r = steps.next();
  }
  return r.value;
}

function entryOf(lang, word, answer) {
  const t = tilesOf(word, lang);
  if (!t || t.length < MIN_LENGTH || t.length > 7) return null;
  const idx = t.map((x) => tileIndex(lang, x));
  let lo = 0;
  let hi = 0;
  for (const i of idx) {
    if (i < 30) lo |= 1 << i;
    else hi |= 1 << (i - 30);
  }
  return { word, tiles: t, idx, len: t.length, lo, hi, answer };
}

/**
 * Prepares a language's word list for the generator: `answers` and `accepted` as read from the list file. Words that
 * are too short or too long for a wheel, or hold a letter outside the alphabet, are left out.
 */
export function buildIndex(lang, lists) {
  return finish(indexSteps(lang, lists));
}

/** buildIndex in steps. */
export function* indexSteps(lang, lists) {
  const seen = new Set();
  const answers = [];
  const all = [];
  let count = 0;
  for (const [list, answer] of [
    [lists.answers, true],
    [lists.accepted, false],
  ]) {
    for (const word of list) {
      if (++count % 1024 === 0) yield;
      if (seen.has(word)) continue;
      const e = entryOf(lang, word, answer);
      if (!e) continue;
      seen.add(word);
      all.push(e);
      if (answer) answers.push(e);
    }
  }
  // Hidden words are the answer words the list marks as common, or every answer word when it marks none.
  const common = lists.common && lists.common.length ? new Set(lists.common) : null;
  // seeds and orders by size, each seed's grid try (tries), and wheels 1 to 31 of the growing journey (head).
  return { lang, answers, all, common, words: seen, alphabet: ALPHABETS[lang].length, seeds: {}, orders: {}, tries: new Map(), head: null };
}

function countsOf(index, entry) {
  const counts = new Int8Array(index.alphabet);
  for (const i of entry.idx) counts[i]++;
  return counts;
}

/** The entries of `list` that the letters of `wheel` (an entry) can make, each letter used at most once. */
function madeFrom(list, wheel, counts) {
  const scratch = new Int8Array(counts.length);
  return list.filter((e) => makes(e, wheel, counts, scratch));
}

// madeFrom in steps, a few thousand entries at a time (for the long list of every real word).
function* madeFromSteps(list, wheel, counts) {
  const scratch = new Int8Array(counts.length);
  const out = [];
  for (let i = 0; i < list.length; i++) {
    if ((i & 4095) === 4095) yield;
    if (makes(list[i], wheel, counts, scratch)) out.push(list[i]);
  }
  return out;
}

// Whether the letters of `wheel` (their `counts`) make entry `e`; `scratch` is room for counting them down.
function makes(e, wheel, counts, scratch) {
  if ((e.lo & ~wheel.lo) !== 0 || (e.hi & ~wheel.hi) !== 0 || e.len > wheel.len) return false;
  scratch.set(counts);
  for (const i of e.idx) {
    if (--scratch[i] < 0) return false;
  }
  return true;
}

const letterKey = (e) =>
  e.idx
    .slice()
    .sort((a, b) => a - b)
    .join(".");

/**
 * The answer words of a size that make good wheels, one per set of letters (anagrams share a wheel), in list order.
 * Computed once per size and kept in the index.
 */
export function seedsOf(index, size) {
  return index.seeds[size] || finish(seedSteps(index, size));
}

// seedsOf in steps, a few words at a time.
function* seedSteps(index, size) {
  if (index.seeds[size]) return index.seeds[size];
  const rule = RULES[size];
  const keys = new Set();
  const seeds = [];
  let count = 0;
  for (const e of index.answers) {
    if (e.len !== size) continue;
    if (++count % 16 === 0) yield;
    const k = letterKey(e);
    if (keys.has(k)) continue;
    keys.add(k);
    const made = madeFrom(index.answers, e, countsOf(index, e));
    if (made.length >= rule.candidates) seeds.push(e);
  }
  if (!index.seeds[size]) index.seeds[size] = seeds;
  return index.seeds[size];
}

/** Picks the words a grid asks for: one long word first, then a mix that leans to longer words. */
function chooseWords(candidates, size, rule, rng) {
  const full = candidates.filter((e) => e.len === size);
  const first = full[pick(rng, full.length)];
  const pool = candidates.filter((e) => e !== first);
  const chosen = [first];
  let short = 0;
  while (chosen.length < rule.maxGrid && pool.length) {
    const weights = pool.map((e) => (e.len === MIN_LENGTH && short >= rule.maxShort ? 0 : e.len * e.len));
    const total = weights.reduce((a, b) => a + b, 0);
    if (total === 0) break;
    let x = rng() * total;
    let i = 0;
    while (x >= weights[i]) {
      x -= weights[i];
      i++;
    }
    const [e] = pool.splice(i, 1);
    if (e.len === MIN_LENGTH) short++;
    chosen.push(e);
  }
  const [head, ...rest] = chosen;
  rest.sort((a, b) => b.len - a.len);
  return [head, ...rest];
}

/** Puts the wheel's letters in an order that never spells the long word, and keeps vowels apart where it can. */
function wheelOrder(lang, word, rng) {
  const target = word.tiles.join("|");
  const vowels = VOWELS[lang];
  let best = null;
  let bestScore = -1;
  for (let i = 0; i < 12; i++) {
    const order = shuffled(word.tiles, rng);
    const text = order.join("|");
    const doubled = `${text}|${text}`;
    const reversed = order.slice().reverse().join("|");
    if (doubled.includes(target) || `${reversed}|${reversed}`.includes(target)) continue;
    let apart = 0;
    for (let k = 0; k < order.length; k++) {
      if (vowels.has(order[k]) !== vowels.has(order[(k + 1) % order.length])) apart++;
    }
    if (apart > bestScore) {
      best = order;
      bestScore = apart;
    }
  }
  return best || shuffled(word.tiles, rng);
}

/**
 * The crossword of one wheel (an answer entry): its candidate words and the best grid they make, or null when they do
 * not make a good enough grid. `puzzleSteps` goes on with the same random numbers, so a wheel this accepts always
 * makes its puzzle. In steps, one layout at a time.
 */
function* gridSteps(index, wheel, rng) {
  const size = wheel.len;
  const rule = RULES[size];
  const counts = countsOf(index, wheel);
  const candidates = madeFrom(index.answers, wheel, counts);
  if (candidates.length < rule.candidates) return null;
  let best = null;
  for (let p = 0; p < PICK_TRIES && !(best && best.words.length >= rule.maxGrid); p++) {
    const chosen = chooseWords(candidates, size, rule, rng);
    for (let t = 0; t < LAYOUT_TRIES; t++) {
      yield;
      const order = [chosen[0], ...shuffled(chosen.slice(1), rng).sort((a, b) => b.len - a.len)];
      const grid = layoutWords(order, rng, rule.maxSide);
      if (grid.words.length < rule.minGrid || !gridIsSound(grid)) continue;
      const area = grid.rows * grid.cols;
      if (
        !best ||
        grid.words.length > best.words.length ||
        (grid.words.length === best.words.length && area < best.rows * best.cols)
      ) {
        best = grid;
      }
    }
  }
  return best ? { best, candidates, counts } : null;
}

// One puzzle from one wheel (an answer entry), or null when its words do not make a good enough grid. In steps: its
// grid, then every real word the wheel makes, a few thousand words at a time.
function* puzzleSteps(index, wheel, rng, meta) {
  const made = yield* gridSteps(index, wheel, rng);
  if (!made) return null;
  yield;
  const { best, candidates, counts } = made;
  const size = wheel.len;
  const inGrid = new Set(best.words.map((w) => w.entry.word));
  const extra = (yield* madeFromSteps(index.all, wheel, counts))
    .map((e) => e.word)
    .filter((w) => !inGrid.has(w))
    .sort();
  const hidden = candidates
    .map((e) => e.word)
    .filter((w) => !inGrid.has(w) && (!index.common || index.common.has(w)))
    .sort();
  const words = best.words
    .map((w) => ({ w: w.entry.word, t: w.entry.tiles, r: w.r, c: w.c, d: w.d }))
    .sort((a, b) => a.t.length - b.t.length || (a.w < b.w ? -1 : a.w > b.w ? 1 : 0));
  return {
    v: 1,
    id: meta.id,
    kind: meta.kind,
    lang: index.lang,
    size,
    day: meta.day || null,
    level: meta.level === undefined ? null : meta.level,
    letters: wheelOrder(index.lang, wheel, rng),
    rows: best.rows,
    cols: best.cols,
    words,
    extra,
    hidden,
  };
}

function orderOf(index, name, size) {
  const k = `${name}:${size}`;
  if (!index.orders[k]) index.orders[k] = shuffled(seedsOf(index, size), rngFor(`${name}-order|${index.lang}|${size}`));
  return index.orders[k];
}

// A wheel starts from its place in an order; when that seed makes no good grid, the next try is 37 places on. In
// steps.
function* fromOrderSteps(index, order, base, salt, meta) {
  const n = order.length;
  if (!n) return null;
  for (let k = 0; k < SEED_TRIES; k++) {
    const wheel = order[(((base + k * 37) % n) + n) % n];
    const puzzle = yield* puzzleSteps(index, wheel, rngFor(`${salt}|${k}`), meta);
    if (puzzle) return puzzle;
    yield;
  }
  return null;
}

// The seed `fromOrderSteps` would make its puzzle from, found the same way but without the puzzle's word lists (in
// steps).
function* seedFromOrderSteps(index, order, base, salt) {
  const n = order.length;
  if (!n) return null;
  for (let k = 0; k < SEED_TRIES; k++) {
    const wheel = order[(((base + k * 37) % n) + n) % n];
    const made = yield* gridSteps(index, wheel, rngFor(`${salt}|${k}`));
    yield;
    if (made) return wheel;
  }
  return null;
}

/** The daily puzzle of a date ("2026-11-03"): the same for every player of that language and word list. */
export function dailyPuzzle(index, day) {
  return finish(dailySteps(index, day));
}

/** dailyPuzzle in steps. */
export function* dailySteps(index, day) {
  yield* seedSteps(index, DAILY_SIZE);
  const order = orderOf(index, "daily", DAILY_SIZE);
  return yield* fromOrderSteps(index, order, dayNumber(day), `daily|${index.lang}|${day}`, {
    id: `d:${index.lang}:${day}`,
    kind: "daily",
    day,
  });
}

/**
 * The first endless wheels of a list that marks common words ask only for those, everyday words a learner knows;
 * later wheels ask for any answer word. Every real word still counts as an extra word.
 */
export const EASY_LEVELS = 500;

function easyIndex(index) {
  if (!index.common) return null;
  if (!index.easy) {
    // Its own caches: a seed's grid depends on the answer words, which differ here.
    index.easy = {
      ...index,
      answers: index.answers.filter((e) => index.common.has(e.word)),
      seeds: {},
      orders: {},
      tries: new Map(),
      head: null,
      places: {},
    };
  }
  return index.easy;
}

// The order a wheel of `size` letters number `level` takes its seed from: the easy order for the first EASY_LEVELS
// wheels of a list with common words, else the full one. `key` names it ("e7", "f6"); `salt` is a fixed size's salt.
function orderFor(index, size, level) {
  const easy = level < EASY_LEVELS ? easyIndex(index) : null;
  const from = easy || index;
  const name = easy ? "easy" : "endless";
  return {
    from,
    key: `${easy ? "e" : "f"}${size}`,
    order: orderOf(from, name, size),
    salt: `${name}|${index.lang}|${size}|${level}`,
  };
}

// orderFor in steps: the order's seeds are found first, a few words at a time.
function* orderSteps(index, size, level) {
  const easy = level < EASY_LEVELS ? easyIndex(index) : null;
  yield* seedSteps(easy || index, size);
  return orderFor(index, size, level);
}

// A fixed size: wheel `level` starts from place `level` of its order, and a seed that makes no grid passes the wheel
// on 37 places. In steps.
function* fixedSteps(index, size, level) {
  const o = yield* orderSteps(index, size, level);
  return yield* fromOrderSteps(o.from, o.order, level, o.salt, { id: `e:${index.lang}:${size}:${level}`, kind: "endless", level });
}

/**
 * The "Growing" setting: 5 letters for wheels 1 to 10 (levels 0 to 9), 6 for wheels 11 to 30, then this pattern of
 * seven wheels over and over, from wheel 31 on: mostly 7 letters, with 6 and 5 in between.
 */
export const GROWING_PATTERN = [7, 6, 7, 7, 6, 7, 5];
const PATTERN_FROM = 30;

/** The letters on growing wheel `level` (from 0). */
export function growingSize(level) {
  if (level < 10) return 5;
  if (level < PATTERN_FROM) return 6;
  return GROWING_PATTERN[(level - PATTERN_FROM) % GROWING_PATTERN.length];
}

// Growing wheels 1 to 31 (levels 0 to 30) are made as they always were, the way a fixed size makes them. From wheel
// 32 each size takes the next free seed of its order: on the first pass through the order, a seed not taken by
// wheels 1 to 31 and, in the full order after an easy part, one whose letters the easy part did not use; on every
// pass, a seed that makes a grid. Only when an order is used up do its letters come round again (round 2).
const HEAD = 31;
// Where each size goes on in the order wheels 1 to 31 took from: after the places those wheels started from.
const GO_ON = { 5: 10, 6: 30, 7: 31 };
// The journey's rules; a cursor or a size kept under other rules is never used.
const JOURNEY_RULES = 1;

// A player whose saves come from the release before the journey had growing wheels made the way fixed sizes make
// them: 5 letters for wheels 1 to 10, 6 for 11 to 30 and 7 from wheel 31 on, each from its own place in its order.
// Wheels 1 to 31 are the journey's own. Past them, the journey begins for that player at the first wheel the earlier
// release did not give them (`from`), and on its first pass through each order it never gives a set of letters the
// earlier release's 7-letter rule gave any of their wheels (a fixed 7 had that rule on every wheel, so a player who
// chose it then and Growing now is covered too). Their journey's size and cursors are kept under `from`.

/**
 * Where the growing journey begins for a player whose saves come from the release before it: 0, the journey as it
 * is, while the wheels that release gave them (`level` played, and one more when a wheel is `open`) are within
 * wheels 1 to 31; else the number of those wheels.
 */
export function journeyFrom(level, open) {
  const had = level + (open ? 1 : 0);
  return had > HEAD ? had : 0;
}

// The earlier release's size for growing wheel `level` (the same as growingSize for wheels 1 to 31).
const earlierSize = (level) => (level < 10 ? 5 : level < 30 ? 6 : 7);

// The sets of letters the earlier release's 7-letter rule gave wheels 1 to `from`, kept per player once found; null
// when the journey is as it is (`from` within wheels 1 to 31). In steps.
function* pastSteps(index, from) {
  if (!(from > HEAD)) return null;
  if (!index.past) index.past = new Map();
  if (!index.past.has(from)) {
    const keys = new Set();
    for (let level = 0; level < from; level++) {
      const o = yield* orderSteps(index, 7, level);
      const wheel = yield* seedFromOrderSteps(o.from, o.order, level, o.salt);
      if (wheel) keys.add(letterKey(wheel));
    }
    if (!index.past.has(from)) index.past.set(from, { from, keys });
  }
  return index.past.get(from);
}

// The first wheel (level) the journey makes: wheel 32, or for a player from the earlier release the one after theirs.
const firstOf = (past) => (past ? past.from : HEAD);

// The places wheels 1 to 31 took, by order (their retries included), and their sets of letters; once per word list.
// The steps that need them find them first (headSteps), so headOf only reads what is kept.
const headOf = (index) => index.head || finish(headSteps(index));

function* headSteps(index) {
  if (index.head) return index.head;
  const taken = {};
  const used = new Set();
  for (let level = 0; level < HEAD; level++) {
    const o = yield* orderSteps(index, growingSize(level), level);
    const n = o.order.length;
    for (let k = 0; k < SEED_TRIES && n; k++) {
      const place = (level + k * 37) % n;
      const made = yield* gridSteps(o.from, o.order[place], rngFor(`${o.salt}|${k}`));
      yield;
      if (made) {
        (taken[o.key] || (taken[o.key] = new Set())).add(place);
        used.add(letterKey(o.order[place]));
        break;
      }
    }
  }
  if (!index.head) index.head = { taken, used };
  return index.head;
}

const startOf = (index, key, size) => (headOf(index).taken[key] ? GO_ON[size] : 0);

// Whether a seed makes a good grid, and with which try (-1: none, and the journey passes over it for good). It
// depends on the seed alone, so its puzzle is the same whichever wheel takes it.
const seedSalt = (index, seed, k) => `seed|${index.lang}|${seed.len}|${letterKey(seed)}|${k}`;

function* trySteps(index, seed) {
  let k = index.tries.get(seed);
  if (k !== undefined) return k;
  k = -1;
  for (let t = 0; t < SEED_TRIES && k < 0; t++) {
    if (yield* gridSteps(index, seed, rngFor(seedSalt(index, seed, t)))) k = t;
    yield;
  }
  index.tries.set(seed, k);
  return k;
}

// Whether the easy part (wheels 1 to EASY_LEVELS of a list with common words) used a seed's letters: wheels 1 to 31
// did, or the easy seed with the same letters makes a grid and comes before `easyAt`, where the easy part's pass
// through its order stopped (all of it once that pass came round).
function* usedEarlySteps(index, seed, easyAt) {
  const key = letterKey(seed);
  if ((yield* headSteps(index)).used.has(key)) return true;
  const easy = easyIndex(index);
  yield* seedSteps(easy, seed.len);
  const order = orderOf(easy, "easy", seed.len);
  if (!easy.places[seed.len]) easy.places[seed.len] = new Map(order.map((e, i) => [letterKey(e), i]));
  const place = easy.places[seed.len].get(key);
  if (place === undefined) return false;
  const n = order.length;
  const at = (place - startOf(index, `e${seed.len}`, seed.len) + n) % n;
  return (easyAt >= n || at < easyAt) && (yield* trySteps(easy, order[place])) >= 0;
}

// The next seed of an order from scan position `pos` (0 is the order's starting place, n its next pass), the scan
// position after it and its round, or null when the order has no seed that makes a grid. `state` holds where each
// order's pass stands (for the easy part's); `past` (pastSteps), the sets of letters a player from the earlier
// release had, which the first pass passes over. In steps.
function* nextSteps(index, o, size, pos, state, past) {
  const n = o.order.length;
  yield* headSteps(index);
  const start = startOf(index, o.key, size);
  const taken = headOf(index).taken[o.key];
  const early = o.key[0] === "f" && Boolean(index.common);
  const easyAt = early ? (state[`e${size}`] || [0, 0])[1] : 0;
  for (const end = pos + 2 * n; pos < end; pos++) {
    const place = (start + pos) % n;
    const seed = o.order[place];
    if (pos < n && taken && taken.has(place)) continue;
    if (pos < n && past && past.keys.has(letterKey(seed))) continue;
    if (pos < n && early && (yield* usedEarlySteps(index, seed, easyAt))) continue;
    if ((yield* trySteps(o.from, seed)) < 0) continue;
    return { seed, pos: pos + 1, round: Math.floor(pos / n) + 1 };
  }
  return null;
}

// How many growing wheels from the journey's first (`first`) up to (not including) `level` took their seed from each
// order.
function patternCounts(index, level, first) {
  const counts = {};
  for (let l = first; l < level; l++) {
    const key = `${l < EASY_LEVELS && index.common ? "e" : "f"}${growingSize(l)}`;
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

/** The word list's fingerprint, so a cursor or a journey's size kept from another list is never used. */
export function listId(index) {
  if (!index.listId) {
    const words = index.all.map((e) => `${e.answer ? "+" : "-"}${e.word}`);
    if (index.common) words.push(...[...index.common].sort().map((w) => `*${w}`));
    index.listId = `${index.lang}${index.all.length}-${fnv(words.join("\n"))}`;
  }
  return index.listId;
}

function fnv(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}

// A cursor: where each order's pass stands before growing wheel `level` ({ "f7": [wheels taken, scan position] }),
// sealed with the word list, for a player from the earlier release with the wheel their journey began at (`from`),
// and a checksum.
function seal(index, level, state, past) {
  const at = {};
  for (const key of Object.keys(state).sort()) at[key] = state[key];
  const body = { v: JOURNEY_RULES, list: listId(index), level, at };
  if (past) body.from = past.from;
  return { ...body, sum: fnv(JSON.stringify(body)) };
}

// The state a cursor holds, when it is the one for wheel `level` of this word list and this player's journey: sealed,
// with the pattern's own counts, and each order's last seed one the journey takes. Else null, and the journey is
// walked from its first wheel.
function* cursorSteps(index, level, cursor, past) {
  if (!cursor || typeof cursor !== "object" || cursor.v !== JOURNEY_RULES || cursor.level !== level) return null;
  if (cursor.list !== listId(index) || !cursor.at || typeof cursor.at !== "object") return null;
  if ((cursor.from === undefined ? null : cursor.from) !== (past ? past.from : null)) return null;
  const at = {};
  for (const key of Object.keys(cursor.at).sort()) at[key] = cursor.at[key];
  const body = { v: cursor.v, list: cursor.list, level, at };
  if (past) body.from = past.from;
  if (cursor.sum !== fnv(JSON.stringify(body))) return null;
  const counts = patternCounts(index, level, firstOf(past));
  if (Object.keys(at).join() !== Object.keys(counts).sort().join()) return null;
  yield* headSteps(index);
  for (const [key, [c, pos]] of Object.entries(at)) {
    const size = Number(key.slice(1));
    const o = yield* orderSteps(index, size, key[0] === "e" ? 0 : EASY_LEVELS);
    const n = o.order.length;
    if (c !== counts[key] || !Number.isInteger(pos) || pos < c || !n) return null;
    if ((yield* trySteps(o.from, o.order[(startOf(index, key, size) + pos - 1) % n])) < 0) return null;
  }
  return Object.fromEntries(Object.entries(at).map(([key, [c, pos]]) => [key, [c, pos]]));
}

// Where each order's pass stands before growing wheel `level` (from the journey's first), from a cursor that fits or
// walked.
function* stateSteps(index, level, cursor, past) {
  const kept = yield* cursorSteps(index, level, cursor, past);
  if (kept) return kept;
  const state = {};
  for (let l = firstOf(past); l < level; l++) {
    const size = growingSize(l);
    const o = yield* orderSteps(index, size, l);
    const [c, pos] = state[o.key] || [0, 0];
    const next = yield* nextSteps(index, o, size, pos, state, past);
    if (!next) return null;
    state[o.key] = [c + 1, next.pos];
  }
  return state;
}

/**
 * Endless wheel `level` (from 0) under a wheel-size setting ("grow", or 5, 6 or 7 letters on every wheel), and with
 * "grow" the cursor for the next wheel. The cursor only saves walking the journey from its first wheel: a missing or
 * wrong one gives the same wheel. `from` is where a player's journey begins (journeyFrom; 0 for a player who began
 * on it).
 */
export function endlessWheel(index, setting, level, cursor, from = 0) {
  return finish(endlessSteps(index, setting, level, cursor, from));
}

/** endlessWheel in steps. */
export function* endlessSteps(index, setting, level, cursor, from = 0) {
  if (setting !== "grow") return { puzzle: yield* fixedSteps(index, setting, level), cursor: null };
  const past = yield* pastSteps(index, from);
  if (level < firstOf(past)) {
    return { puzzle: yield* fixedSteps(index, earlierSize(level), level), cursor: seal(index, level + 1, {}, past) };
  }
  const state = yield* stateSteps(index, level, cursor, past);
  const size = growingSize(level);
  const o = yield* orderSteps(index, size, level);
  const [c, pos] = (state && state[o.key]) || [0, 0];
  const next = state && (yield* nextSteps(index, o, size, pos, state, past));
  if (!next) return { puzzle: null, cursor: null };
  const k = yield* trySteps(o.from, next.seed);
  const puzzle = yield* puzzleSteps(o.from, next.seed, rngFor(seedSalt(o.from, next.seed, k)), {
    id: `e:${index.lang}:${size}:${level}`,
    kind: "endless",
    level,
  });
  return { puzzle, cursor: seal(index, level + 1, { ...state, [o.key]: [c + 1, next.pos] }, past) };
}

/** Endless puzzle number `level` (from 0) under a wheel-size setting; see endlessWheel. */
export function endlessPuzzle(index, setting, level, cursor, from = 0) {
  return endlessWheel(index, setting, level, cursor, from).puzzle;
}

/**
 * The journey's size walked in steps: how many wheels come before a set of letters comes round again, under a
 * wheel-size setting. For a player from the earlier release (`from`), the wheels they had count as wheels played,
 * and their sets of letters as sets they have seen.
 */
function* journeySteps(index, setting, from) {
  const past = setting === "grow" ? yield* pastSteps(index, from) : null;
  const seen = new Set(past ? past.keys : []);
  if (past) for (const key of (yield* headSteps(index)).used) seen.add(key);
  const state = {};
  for (let level = past ? past.from : 0; ; level++) {
    let key = null;
    if (setting !== "grow" || level < HEAD) {
      const o = yield* orderSteps(index, setting === "grow" ? growingSize(level) : setting, level);
      const wheel = yield* seedFromOrderSteps(o.from, o.order, level, o.salt);
      key = wheel && letterKey(wheel);
    } else {
      const o = yield* orderSteps(index, growingSize(level), level);
      const [c, pos] = state[o.key] || [0, 0];
      const next = yield* nextSteps(index, o, growingSize(level), pos, state, past);
      if (next && next.round === 1) {
        state[o.key] = [c + 1, next.pos];
        key = letterKey(next.seed);
      }
    }
    if (key === null || seen.has(key)) return level;
    seen.add(key);
  }
}

/** The journey's size under a wheel-size setting, walked at once (dev/check-game.mjs). */
export function journeySize(index, setting, from = 0) {
  return finish(journeySteps(index, setting, from));
}

/**
 * What a journey's size is kept under: it changes with the word list, the setting, the journey's rules and, for a
 * player from the earlier release, the wheel their journey began at.
 */
export function journeyKey(index, setting, from = 0) {
  const own = setting === "grow" && from > HEAD ? `|${from}` : "";
  return `${listId(index)}|${setting}|${JOURNEY_RULES}${own}`;
}

/**
 * The journey's size for a worker or a page that must stay free for puzzles: walked in slices with `await pause()`
 * between them (by default the next turn of the event loop), or `known.n` when `known.key` fits. Resolves to
 * { key, n }.
 */
export async function journeyInSteps(index, setting, known, from = 0, pause = nextTurn) {
  const key = journeyKey(index, setting, from);
  if (known && known.key === key && Number.isInteger(known.n) && known.n > 0) return { key, n: known.n };
  return { key, n: await inSlices(journeySteps(index, setting, from), pause) };
}

const nextTurn = () => new Promise((resolve) => setTimeout(resolve, 0));
