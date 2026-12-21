// Checks the game's logic without a browser (Node 22): the letters, the word lists, the puzzle generator and the
// state of a puzzle. Run from anywhere: node dev/check-game.mjs [days]   (default: a year of daily wheels)
// Exits with 1 and a list of problems when anything fails.

import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { tiles, normalise, ALPHABETS } from "../package/js/core/letters.mjs";
import { parseWordList } from "../package/js/core/wordlist.mjs";
import { addDays, FIRST_DAY, streaks, daysBetween } from "../package/js/core/dates.mjs";
import {
  buildIndex,
  indexSteps,
  dailyPuzzle,
  dailySteps,
  endlessPuzzle,
  endlessWheel,
  endlessSteps,
  inSlices,
  journeyInSteps,
  journeyFrom,
  journeyKey,
  listId,
  growingSize,
  journeySize,
  EASY_LEVELS,
  seedsOf,
  SIZES,
  RULES,
  DAILY_SIZE,
} from "../package/js/wheel/generator.mjs";
import { gridIsSound } from "../package/js/wheel/layout.mjs";
import {
  newState,
  tryWord,
  hintCell,
  showCell,
  hintsLeft,
  hiddenOf,
  hiddenFound,
  isComplete,
  jarLevel,
  FREE_HINTS,
  EXTRAS_PER_HINT,
} from "../package/js/wheel/puzzle.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const DAYS = Number(process.argv[2] || 365);
const LEVELS = 150;
const problems = [];
const fail = (text) => problems.push(text);
const eq = (a, b, what) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) fail(`${what}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`);
};

// ---- letters
eq(tiles("chlieb", "sk"), ["ch", "l", "i", "e", "b"], "chlieb splits with CH as one tile");
eq(tiles("medzi", "sk"), ["m", "e", "d", "z", "i"], "dz stays two tiles");
eq(tiles("džem", "sk"), ["d", "ž", "e", "m"], "dž stays two tiles");
eq(tiles("kôň", "sk"), ["k", "ô", "ň"], "kôň keeps its diacritics");
eq(tiles("kôň", "sk"), ["k", "ô", "ň"], "decomposed letters are composed first (NFC)");
eq(tiles("KÔŇ", "sk"), ["k", "ô", "ň"], "capitals are lowered");
eq(tiles("café", "en"), null, "é is no English letter");
eq(tiles("Ťava", "sk"), ["ť", "a", "v", "a"], "Ť is lowered to ť");
eq(normalise(" Ľad "), "ľad", "normalise trims and lowers");
eq(ALPHABETS.sk.length, 44, "the Slovak alphabet has 44 tiles here (ch one, dz and dž two)");

eq(tiles("CHLÉB", "cs"), ["ch", "l", "é", "b"], "Czech CH is one tile");
eq(tiles("ŘEKA", "cs"), ["ř", "e", "k", "a"], "Czech Ř is one letter");
eq(tiles("Ku\u030An\u030C", "cs"), ["k", "ů", "ň"], "decomposed Czech letters");
eq(tiles("děti", "cs"), ["d", "ě", "t", "i"], "Czech ě");
eq(tiles("kôň", "cs"), null, "ô is Slovak only");
eq(tiles("kůň", "sk"), null, "ů is Czech only");

// ---- dates
eq(addDays("2026-12-31", 1), "2027-01-01", "addDays crosses the year");
eq(daysBetween("2027-03-27", "2027-03-29"), 2, "daysBetween ignores summer time");
eq(
  streaks(new Set(["2026-11-01", "2026-11-02", "2026-11-04", "2026-11-05", "2026-11-06"]), "2026-11-07"),
  { current: 3, longest: 3 },
  "a streak stays alive until a whole day is missed",
);
eq(streaks(new Set(["2026-11-01"]), "2026-11-03"), { current: 0, longest: 1 }, "a missed day ends a streak");

// ---- lists and puzzles
function readList(lang) {
  return parseWordList(readFileSync(join(here, "..", "package", "data", `words-${lang}.txt`), "utf8"));
}

function letterCounts(list) {
  const m = new Map();
  for (const x of list) m.set(x, (m.get(x) || 0) + 1);
  return m;
}

function canMake(wordTiles, wheel) {
  const have = letterCounts(wheel);
  for (const x of wordTiles) {
    if (!have.get(x)) return false;
    have.set(x, have.get(x) - 1);
  }
  return true;
}

function checkPuzzle(index, lists, p, what) {
  if (!p) {
    fail(`${what}: no puzzle`);
    return;
  }
  const rule = RULES[p.size];
  const answers = new Set(lists.answers);
  const all = new Set([...lists.answers, ...lists.accepted]);
  if (p.words.length < rule.minGrid) fail(`${what}: only ${p.words.length} grid words`);
  if (p.letters.length !== p.size) fail(`${what}: ${p.letters.length} letters on a wheel of ${p.size}`);
  if (!p.words.some((w) => w.t.length === p.size)) fail(`${what}: no word uses every letter`);
  if (p.rows > rule.maxSide || p.cols > rule.maxSide) fail(`${what}: grid ${p.rows}x${p.cols} is too big`);
  for (const w of p.words) {
    if (!answers.has(w.w)) fail(`${what}: grid word ${w.w} is not an answer word`);
    if (!canMake(w.t, p.letters)) fail(`${what}: grid word ${w.w} cannot be made from ${p.letters.join("")}`);
    eq(w.t, tiles(w.w, index.lang), `${what}: tiles of ${w.w}`);
  }
  // Hidden words: common answer words the wheel makes and the grid does not use; bonus words are the rest.
  const common = lists.common && lists.common.length ? new Set(lists.common) : answers;
  const extra = new Set(p.extra);
  if (!Array.isArray(p.hidden)) fail(`${what}: no hidden words list`);
  for (const h of hiddenOf(p)) {
    if (!common.has(h) || !answers.has(h)) fail(`${what}: hidden word ${h} is not a common answer word`);
    if (!extra.has(h)) fail(`${what}: hidden word ${h} is not among the extra words`);
  }
  const hiddenSet = new Set(hiddenOf(p));
  for (const x of p.extra) {
    if (!hiddenSet.has(x) && common.has(x)) fail(`${what}: ${x} is common but counted as a bonus word`);
  }
  for (const x of p.extra) {
    if (!all.has(x)) fail(`${what}: extra word ${x} is not in the list`);
    if (!canMake(tiles(x, index.lang), p.letters)) fail(`${what}: extra word ${x} cannot be made`);
    if (p.words.some((w) => w.w === x)) fail(`${what}: ${x} is both a grid word and an extra word`);
  }
  const grid = {
    rows: p.rows,
    cols: p.cols,
    words: p.words.map((w) => ({ entry: { tiles: w.t }, r: w.r, c: w.c, d: w.d })),
  };
  if (!gridIsSound(grid)) fail(`${what}: the grid makes words that are not in it, or falls apart`);
  // Every word the wheel can make is either a grid word or an extra word: the game accepts exactly these.
  for (const w of [...lists.answers, ...lists.accepted]) {
    const t = tiles(w, index.lang);
    if (t && t.length >= 3 && t.length <= p.size && canMake(t, p.letters)) {
      if (!p.words.some((g) => g.w === w) && !p.extra.includes(w)) fail(`${what}: ${w} can be made but does not count`);
    }
  }
}

function solve(p, what) {
  let s = newState(p);
  // A word that differs only in its diacritics never counts as the word.
  for (const w of p.words) {
    const plain = w.w.normalize("NFD").replace(/[̀-ͯ]/g, "");
    if (plain !== w.w && !p.extra.includes(plain) && !p.words.some((g) => g.w === plain)) {
      const r = tryWord(p, s, Array.from(plain));
      if (r.result !== "unknown") fail(`${what}: ${plain} (without diacritics) counted as ${r.result}`);
    }
  }
  eq(tryWord(p, s, p.letters.slice(0, 2)).result, "short", `${what}: two letters are too short`);
  // Hints: three free ones, then none.
  let h = s;
  for (let i = 0; i < FREE_HINTS; i++) {
    const key = hintCell(p, h);
    const next = key && showCell(p, h, key);
    if (!next) fail(`${what}: hint ${i + 1} showed nothing`);
    else h = next;
  }
  if (!h.done) {
    eq(hintsLeft(h), 0, `${what}: hints left after three`);
    const key = hintCell(p, h);
    if (key && showCell(p, h, key) !== null) fail(`${what}: a fourth hint worked without extra words`);
  }
  // Solving by typing every grid word.
  for (const w of p.words) {
    const r = tryWord(p, s, w.t);
    if (r.result !== "found" && !(r.result === "again" && s.found.includes(w.w)))
      fail(`${what}: ${w.w} -> ${r.result}`);
    s = r.state;
  }
  if (!s.done) fail(`${what}: not done after every word`);
  // Solved, then complete once every hidden word is found; the jar fills by every extra word.
  if (isComplete(p, s) !== (hiddenOf(p).length === 0)) fail(`${what}: complete before its hidden words`);
  for (const h of hiddenOf(p)) {
    const r = tryWord(p, s, tiles(h, p.lang));
    if (r.result !== "extra" || r.kind !== "hidden") fail(`${what}: hidden word ${h} -> ${r.result}/${r.kind}`);
    s = r.state;
    if (tryWord(p, s, tiles(h, p.lang)).result !== "extraAgain") fail(`${what}: hidden word twice`);
  }
  if (!isComplete(p, s)) fail(`${what}: not complete after every hidden word`);
  eq(hiddenFound(p, s), hiddenOf(p).length, `${what}: hidden words counted`);
  const bonus = p.extra.find((x) => !hiddenOf(p).includes(x));
  if (bonus) {
    const r = tryWord(p, s, tiles(bonus, p.lang));
    if (r.result !== "extra" || r.kind !== "bonus") fail(`${what}: bonus word ${bonus} -> ${r.result}/${r.kind}`);
    s = r.state;
  }
  eq(jarLevel(s), s.extras.length % EXTRAS_PER_HINT, `${what}: the jar's level`);
}

// ---- the growing journey: 5 letters for wheels 1 to 10, 6 for 11 to 30, then 7, 6, 7, 7, 6, 7, 5 over and over
eq(
  Array.from({ length: 51 }, (_, level) => growingSize(level)).join(""),
  "5555555555" + "66666666666666666666" + "7677675" + "7677675" + "7677675",
  "growing sizes by wheel number",
);
// The released game's growing wheels before the pattern: 5 letters up to wheel 10, 6 up to 30, then 7.
const releasedGrowing = (level) => (level < 10 ? 5 : level < 30 ? 6 : 7);
// Where the journey begins for a player whose saves come from it: as it is while their wheels are within 1 to 31.
eq(
  [[0, false], [30, false], [30, true], [31, false], [31, true], [38, true], [600, false]].map(([l, open]) => journeyFrom(l, open)),
  [0, 0, 0, 0, 32, 39, 600],
  "where the journey begins for a player who updates",
);
// Fixed-size endless wheels 1 to 60 as the released game makes them from today's word lists. A rebuilt word list
// changes them (and every wheel not yet played); then this check prints the new value to put here.
const FIXED_WHEELS = { sk: "adef0c45a3b28582", en: "f52f4570721415d6", cs: "2974107b8ea93292" };
// Every wheel of the growing journey of a player who began on it (wheels 1 to N + 1, each from the cursor the wheel
// before gave), and the daily wheels of the year from the first day, as this version makes them: a change to how
// wheels are made, or to the word lists, changes these.
const JOURNEY_WHEELS = { sk: "d13a8c5e1bb60699", en: "099dc1b8af653bc0", cs: "3bd6247f3abceeaa" };
const DAILY_WHEELS = { sk: "90f3b3f5e0a6d820", en: "13007bc56c3d3d15", cs: "42464902ed214c47" };
const digest = (puzzles) => createHash("sha256").update(JSON.stringify(puzzles)).digest("hex").slice(0, 16);
const letterSet = (p) => p.letters.slice().sort().join("|");
const table = [];
const walks = [];

// The first endless wheels of a list with common words ask only for those.
function checkEasy(lists, p, level, what) {
  if (!p || !lists.common.length || level >= EASY_LEVELS) return;
  const common = new Set(lists.common);
  for (const w of p.words) if (!common.has(w.w)) fail(`${what}: ${w.w} is not a common word on an easy wheel`);
}

const report = [];
for (const lang of ["sk", "en", "cs"]) {
  const lists = readList(lang);
  const t0 = Date.now();
  const index = buildIndex(lang, lists);
  const seeds = Object.fromEntries(SIZES.map((s) => [s, seedsOf(index, s).length]));
  const t1 = Date.now();
  if (seeds[DAILY_SIZE] < 366) fail(`${lang}: too few letter sets for a year of daily wheels`);
  const grids = [];
  const extras = [];
  const hiddens = [];
  const bonuses = [];
  const dailies = [];
  let worst = 0;
  for (let d = 0; d < DAYS; d++) {
    const day = addDays(FIRST_DAY, d);
    const s = Date.now();
    const p = dailyPuzzle(index, day);
    worst = Math.max(worst, Date.now() - s);
    const what = `${lang} daily ${day}`;
    checkPuzzle(index, lists, p, what);
    if (d < 365) dailies.push(p);
    if (!p) continue;
    if (p.size !== DAILY_SIZE) fail(`${what}: size ${p.size}`);
    if (d < 40) solve(p, what);
    grids.push(p.words.length);
    extras.push(p.extra.length);
    hiddens.push(hiddenOf(p).length);
    bonuses.push(p.extra.length - hiddenOf(p).length);
    if (d < 10) eq(dailyPuzzle(index, day), p, `${what} is the same when made again`);
  }
  if (DAYS >= 365) eq(digest(dailies), DAILY_WHEELS[lang], `${lang} daily wheels of the first year`);
  const fresh = buildIndex(lang, readList(lang));
  eq(dailyPuzzle(fresh, "2026-11-15"), dailyPuzzle(index, "2026-11-15"), `${lang}: the same day from a new index`);
  for (const size of SIZES) {
    for (let level = 0; level < LEVELS; level++) {
      const p = endlessPuzzle(index, size, level);
      checkPuzzle(index, lists, p, `${lang} endless ${size}/${level}`);
      if (p && level < 15) solve(p, `${lang} endless ${size}/${level}`);
      checkEasy(lists, p, level, `${lang} endless ${size}/${level}`);
    }
  }
  // Growing wheels 1 to 31 are the ones the released game made (a player's early wheels never change), and fixed
  // sizes are as they were.
  for (let level = 0; level <= 30; level++) {
    eq(endlessPuzzle(index, "grow", level), endlessPuzzle(index, releasedGrowing(level), level), `${lang} growing wheel ${level + 1}`);
  }
  const fixed = [5, 6, 7].flatMap((size) => Array.from({ length: 60 }, (_, level) => endlessPuzzle(index, size, level)));
  eq(createHash("sha256").update(JSON.stringify(fixed)).digest("hex").slice(0, 16), FIXED_WHEELS[lang], `${lang} fixed-size wheels 1 to 60`);
  // The journey's size under each setting, from its walk (timed on a fresh index), checked against the wheels
  // themselves, each growing wheel made from the cursor the wheel before gave: no set of letters comes back within
  // the size, and the wheel after it repeats one.
  const journey = {};
  const cold = buildIndex(lang, lists);
  const t2 = Date.now();
  journey.grow = journeySize(cold, "grow");
  walks.push(`${lang} ${Date.now() - t2} ms`);
  for (const setting of ["grow", ...SIZES]) {
    const n = setting === "grow" ? journey.grow : journeySize(index, setting);
    journey[setting] = n;
    const seen = new Set();
    const wheels = [];
    let cursor = null;
    for (let level = 0; level <= n; level++) {
      const before = cursor;
      const made = endlessWheel(index, setting, level, cursor);
      const p = made.puzzle;
      wheels.push(p);
      if (!p) {
        fail(`${lang} ${setting}: no wheel ${level + 1}`);
        break;
      }
      cursor = made.cursor;
      if (setting === "grow" && p.size !== growingSize(level)) fail(`${lang} growing wheel ${level + 1}: ${p.size} letters`);
      if (level < n && seen.has(letterSet(p))) fail(`${lang} ${setting}: wheel ${level + 1} repeats a set of letters within ${n}`);
      if (level === n && !seen.has(letterSet(p))) fail(`${lang} ${setting}: wheel ${n + 1} is new, so ${n} is short`);
      seen.add(letterSet(p));
      // The same wheel from a rebuilt cursor (none), from a wrong one and on a second call.
      if (setting === "grow" && (level % 97 === 40 || level === 31 || level === EASY_LEVELS || level === n)) {
        const what = `${lang} growing wheel ${level + 1}`;
        eq(endlessPuzzle(index, "grow", level), p, `${what} from a rebuilt cursor`);
        eq(endlessPuzzle(index, "grow", level, before), p, `${what} made again`);
        if (before) {
          const key = Object.keys(before.at)[0];
          const wrong = key ? { ...before, at: { ...before.at, [key]: [before.at[key][0], before.at[key][1] + 1] } } : before;
          eq(endlessPuzzle(index, "grow", level, wrong), p, `${what} from a wrong cursor`);
          eq(endlessPuzzle(index, "grow", level, { ...before, level: level - 1 }), p, `${what} from another wheel's cursor`);
          eq(endlessPuzzle(cold, "grow", level, before), p, `${what} from a stored cursor on a new index`);
        }
      }
    }
    if (setting === "grow") eq(digest(wheels), JOURNEY_WHEELS[lang], `${lang} growing journey, wheel by wheel`);
  }
  if (!(journey.grow > journey[7])) fail(`${lang}: the growing journey (${journey.grow}) is not longer than 7 letters' (${journey[7]})`);
  // A player who updates from the release before the journey, whose Growing wheels past wheel 31 each took the next
  // place of the 7-letter order (as a fixed 7 does on every wheel), and who has wheel `level` open: the journey goes
  // on from the wheel after it and never gives a set of letters either rule gave that player, until its own size
  // for them, which its walk says.
  {
    const steps = lang === "en" ? [39, 120, 300, 600, 1200] : [39, 120, 300, 600];
    const lines = [];
    for (const level of steps) {
      const from = level + 1;
      const had = new Set();
      for (let l = 0; l < from; l++) {
        had.add(letterSet(endlessPuzzle(index, releasedGrowing(l), l)));
        had.add(letterSet(endlessPuzzle(index, 7, l)));
      }
      const n = journeySize(index, "grow", from);
      const what = `${lang}, a Growing player from wheel ${level + 1}`;
      if (!(n >= from)) fail(`${what}: the journey's size ${n} is below the wheels they had`);
      const seen = new Set();
      let cursor = null;
      let again = 0;
      for (let l = from; l <= Math.max(n, from); l++) {
        const made = endlessWheel(index, "grow", l, cursor, from);
        const p = made.puzzle;
        if (!p) {
          fail(`${what}: no wheel ${l + 1}`);
          break;
        }
        cursor = made.cursor;
        const set = letterSet(p);
        if (p.size !== growingSize(l)) fail(`${what}: wheel ${l + 1} has ${p.size} letters`);
        if (l < n && (had.has(set) || seen.has(set))) again++;
        if (l === n && !had.has(set) && !seen.has(set)) fail(`${what}: wheel ${n + 1} is new, so ${n} is short`);
        seen.add(set);
        if (l === from || l === n || l % 211 === 0) eq(endlessPuzzle(index, "grow", l, null, from), p, `${what}: wheel ${l + 1} without a cursor`);
      }
      if (again) fail(`${what}: ${again} wheels before ${n} give a set of letters the player had`);
      lines.push(`${level + 1}: ${n}`);
    }
    report.push(`${lang}: the journey's size for a Growing player who updates on wheel ${lines.join(", ")}`);
    // Kept apart: the journey's size and cursors of a player who updates are never taken for those of a player who
    // began on the journey, nor the other way round; a player who updates within wheels 1 to 31 has today's journey.
    const from = 121;
    eq(journeyKey(index, "grow", 0), `${listId(index)}|grow|1`, `${lang}: the journey's key of a player who began on it`);
    eq(journeyKey(index, "grow", 31), journeyKey(index, "grow", 0), `${lang}: a player who updates within wheels 1 to 31`);
    if (journeyKey(index, "grow", from) === journeyKey(index, "grow", 0)) fail(`${lang}: a player who updates has no key of their own`);
    eq(journeyKey(index, 6, from), journeyKey(index, 6, 0), `${lang}: a fixed size has no journey of its own`);
    let fresh = null;
    let own = null;
    for (let l = 0; l < 130; l++) {
      if (l < 125) fresh = endlessWheel(index, "grow", l, fresh).cursor;
      if (l >= from && l < 125) own = endlessWheel(index, "grow", l, own, from).cursor;
    }
    eq(endlessPuzzle(index, "grow", 125, fresh, from), endlessPuzzle(index, "grow", 125, null, from), `${lang}: a fresh player's cursor is not taken for one who updates`);
    eq(endlessPuzzle(index, "grow", 125, own), endlessPuzzle(index, "grow", 125, fresh), `${lang}: an updating player's cursor is not taken for a fresh one`);
    for (const l of [31, 40, 125]) eq(endlessPuzzle(index, "grow", l, null, 31), endlessPuzzle(index, "grow", l), `${lang}: wheel ${l + 1} of a player who updates within wheels 1 to 31`);
    for (const l of [0, 12, 30, 31]) eq(endlessPuzzle(index, 7, l, null, from), endlessPuzzle(index, 7, l), `${lang}: a fixed size is the same for every player`);
  }
  // Made in slices, as a page without a worker makes them, on an index made in slices: the same wheels and sizes.
  {
    const pause = () => new Promise((resolve) => setImmediate(resolve));
    const sliced = await inSlices(indexSteps(lang, lists), pause, 1);
    eq(sliced.answers.length + sliced.all.length, index.answers.length + index.all.length, `${lang}: an index made in slices`);
    let cursor = null;
    for (const level of [0, 30, 31, 32, 33, 120]) {
      const made = await inSlices(endlessSteps(sliced, "grow", level, cursor), pause, 1);
      eq(made.puzzle, endlessPuzzle(index, "grow", level), `${lang}: growing wheel ${level + 1} made in slices`);
      cursor = made.cursor;
    }
    for (const size of SIZES) eq((await inSlices(endlessSteps(sliced, size, 77, null), pause, 1)).puzzle, endlessPuzzle(index, size, 77), `${lang}: ${size} letters, wheel 78 made in slices`);
    eq(await inSlices(dailySteps(sliced, "2026-12-24"), pause, 1), dailyPuzzle(index, "2026-12-24"), `${lang}: a daily wheel made in slices`);
    eq((await journeyInSteps(buildIndex(lang, lists), "grow", null, 0, pause)).n, journey.grow, `${lang}: the journey's size counted in slices`);
    eq((await journeyInSteps(buildIndex(lang, lists), "grow", null, 301, pause)).n, journeySize(index, "grow", 301), `${lang}: an updating player's size counted in slices`);
  }
  table.push(`${lang}  grow ${journey.grow}  5: ${journey[5]}  6: ${journey[6]}  7: ${journey[7]}`);
  // The last easy wheels and the first ones after them.
  for (let level = EASY_LEVELS - 3; level < EASY_LEVELS + 3; level++) {
    const p = endlessPuzzle(index, 7, level);
    checkPuzzle(index, lists, p, `${lang} endless 7/${level}`);
    checkEasy(lists, p, level, `${lang} endless 7/${level}`);
  }
  const avg = (a) => (a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)).toFixed(1);
  report.push(
    `${lang}: ${lists.answers.length} answer + ${lists.accepted.length} accepted words; good wheels by size ` +
      `${JSON.stringify(seeds)} (index ${t1 - t0} ms); journey before a set of letters comes back ` +
      `${JSON.stringify(journey)}; ${DAYS} daily wheels: ${avg(grids)} grid words ` +
      `(min ${Math.min(...grids)}), ${avg(extras)} extra words (min ${Math.min(...extras)}): ${avg(hiddens)} hidden ` +
      `(min ${Math.min(...hiddens)}, max ${Math.max(...hiddens)}, none in ${hiddens.filter((n) => n === 0).length}) ` +
      `and ${avg(bonuses)} bonus; slowest ${worst} ms`,
  );
}

console.log(report.join("\n"));
console.log(`journey before a set of letters comes back:\n  ${table.join("\n  ")}\ngrowing walk on a fresh index: ${walks.join(", ")}`);
if (problems.length) {
  console.error(`${problems.length} problems:`);
  for (const p of problems.slice(0, 60)) console.error(`  ${p}`);
  process.exitCode = 1;
} else console.log("all checks passed");
