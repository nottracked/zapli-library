import assert from "node:assert/strict";
import { gameModules, page } from "./page.mjs";

const { PipTraining: T, PipGames: games } = gameModules();
const clone = (data) => JSON.parse(JSON.stringify(data));
const t = (en) => en;
const day = T.today(new Date(2026, 11, 15));
const rounds = (id) => games[id].rounds;
let sets = 0;

// The placement rule written out on its own, apart from the app's code. A right
// answer raises the level by the step. A miss lowers it by the step and halves the
// step. N-Back keeps one level for a whole set, so the set is one answer there.
const steady = (id) => id === "shift";
function move(state, ok) {
  if (ok)
    return { level: Math.min(30, state.level + state.step), step: state.step, done: state.done || state.level === 30 };
  const step = Math.max(1, Math.floor(state.step / 2));
  return { level: Math.max(1, state.level - state.step), step, done: state.done || step <= 2 };
}
function expected(id, start, answer) {
  let state = { level: start, step: steady(id) ? 12 : 8, done: false };
  const played = [];
  for (let set = 0; set < 3 && !state.done; set++) {
    const levels = [];
    let right = 0;
    for (let round = 0; round < rounds(id); round++) {
      levels.push(state.level);
      const ok = answer(set, round, state.level);
      right += ok;
      if (!steady(id)) state = move(state, ok);
    }
    if (steady(id)) {
      const ok = right >= 0.8 * rounds(id);
      // Nothing is lower than level 1, so a missed set there ends the search.
      if (!ok && state.level === 1) state.done = true;
      state = move(state, ok);
    }
    played.push({ levels, after: state.level });
  }
  return played;
}

// The app's own staircase, driven through the same calls the interface makes.
function place(id, start, answer, language = "en") {
  const state = T.profile(language);
  state.relaxed = true;
  T.opening(state, id, "choose", start);
  T.opening(state, id, "find");
  assert.equal(state.newGame, "find");
  const played = [];
  for (let set = 0; state.skills[id].placement; set++) {
    assert.ok(set < 3, id + " placement runs past three sets");
    const run = T.start(state, id, id);
    assert.ok(run.placement, id);
    const levels = [];
    while (run.answers.length < rounds(id)) {
      const ctx = T.context(run, t);
      levels.push(ctx.rank);
      T.assess(state, run, ctx, answer(set, ctx.round, ctx.rank), 5);
      assert.ok(run.rating >= 1 && run.rating <= 30 && Number.isInteger(run.rating), id + " " + run.rating);
    }
    const result = T.record(state, id, day);
    assert.equal(result.rankDelta, result.rank - result.initial);
    assert.equal(result.placement.done, !state.skills[id].placement);
    played.push({ levels, after: state.skills[id].rating });
    sets++;
  }
  return { state, played };
}
function same(id, start, answer) {
  const { state, played } = place(id, start, answer);
  assert.deepEqual(played, expected(id, start, answer), id + " from " + start);
  return { state, played };
}

// All hits reach level 30 within the sets the rule allows. All misses stay at 1 and end after one set.
for (const id of T.ids) {
  const hits = same(id, 1, () => true);
  assert.equal(hits.state.skills[id].rating, 30, id);
  assert.equal(hits.played.length, steady(id) ? 3 : rounds(id) >= 5 ? 1 : 2, id);
  if (rounds(id) >= 5 && !steady(id)) assert.deepEqual(hits.played[0].levels.slice(0, 5), [1, 9, 17, 25, 30]);
  const misses = same(id, 1, () => false);
  assert.equal(misses.state.skills[id].rating, 1, id);
  assert.equal(misses.played.length, 1, id);
  assert.equal(misses.state.skills[id].placement, null);
}

// Wherever the misses fall, the result is the staircase's. The level never leaves 1 to 30.
function seeded(seed) {
  let x = seed;
  return () => ((x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) + 0x297a2d39) >>> 0) / 4294967296;
}
const random = seeded(20261220);
for (const id of T.ids) {
  for (let miss = 0; miss < rounds(id); miss++) same(id, 1, (set, round) => set > 0 || round !== miss);
  for (const start of [1, 7, 14, 22, 30]) {
    for (let trial = 0; trial < 6; trial++) {
      const odds = [0.2, 0.5, 0.8][trial % 3];
      const answers = Array.from({ length: 3 * rounds(id) }, () => random() < odds);
      same(id, start, (set, round) => answers[set * rounds(id) + round]);
    }
  }
}

// N-Back moves once per set. 10 of 12 right counts as a right set, 9 of 12 as a missed one.
for (const [right, after] of [
  [10, 27],
  [9, 3],
]) {
  const state = T.profile("en");
  T.opening(state, "shift", "choose", 15);
  T.opening(state, "shift", "find");
  const run = T.start(state, "shift", "shift");
  while (run.answers.length < 12) {
    const ctx = T.context(run, t);
    assert.equal(ctx.rank, 15);
    T.assess(state, run, ctx, ctx.round < right, 5);
    if (run.answers.length < 12) assert.equal(run.rating, 15);
  }
  T.record(state, "shift", day);
  assert.equal(state.skills.shift.rating, after);
}

// A placement saved mid-set and mid-staircase restores exactly and plays on the same way.
for (const [id, stop] of [
  ["lake", 2],
  ["parcel", 4],
  ["shift", 15],
]) {
  const state = T.profile("sk");
  T.opening(state, id, "find");
  const answer = (n) => n % 7 !== 3;
  let n = 0;
  let run = T.start(state, id, id);
  const step = (target) => {
    if (!state.active[id]) run = T.start(state, id, id);
    const ctx = T.context(run, t);
    T.assess(target, run, ctx, answer(n++), 4);
    if (run.answers.length === rounds(id)) T.record(target, id, day);
  };
  while (n < stop) step(state);
  const saved = JSON.stringify(state);
  const restored = T.restore(JSON.parse(saved));
  assert.deepEqual(clone(restored), JSON.parse(saved));
  assert.ok(restored.skills[id].placement || restored.active[id]?.placement, id);
  // New sets draw new puzzle seeds, so compare what the staircase decides.
  const levels = (s) =>
    clone({
      rating: s.rating,
      placement: s.placement,
      plays: s.plays,
      trend: s.trend.map((r) => [r.rank, r.rankDelta, r.acc]),
    });
  const rest = n;
  while (state.skills[id].placement || state.active[id]) step(state);
  const finish = levels(state.skills[id]);
  n = rest;
  Object.assign(state, restored);
  run = state.active[id];
  while (state.skills[id].placement || state.active[id]) step(state);
  assert.deepEqual(levels(state.skills[id]), finish, id);
  assert.ok(finish.plays >= 2, id);
}

// A placement set is a rated set: points, plays, history and the missed questions for review.
{
  const state = T.profile("en");
  T.opening(state, "lake", "find");
  const run = T.start(state, "lake", "lake");
  while (run.answers.length < 5) {
    const ok = run.answers.length !== 4;
    T.assess(state, run, T.context(run, t), ok, 6, { metric: "recall", answerMs: 2000, value: 2, eligible: ok });
  }
  const result = T.record(state, "lake", day);
  const s = state.skills.lake;
  assert.deepEqual(clone(run.answers.map((a) => a.r)), [1, 9, 17, 25, 30]);
  assert.equal(s.plays, 1);
  assert.equal(s.rating, 22);
  assert.deepEqual(clone(s.placement), { level: 22, step: 4, sets: 1 });
  assert.equal(result.rankDelta, 21);
  assert.ok(result.points > 0 && s.best === result.points);
  assert.equal(s.history[day].plays, 1);
  assert.equal(s.history[day].rankDelta, 21);
  assert.equal(s.review.length, 1);
  assert.equal(s.review[0].rank, 30);
  assert.equal(state.log[0].placement.done, false);
  assert.deepEqual(Object.keys(s.records).map(Number), [1, 9, 17, 25, 30]);
  assert.equal(T.fresh(state, "lake"), false);
}

// A chosen level starts adaptive play there, and the last choice is remembered for the next new game's sheet.
{
  const state = T.profile("cs");
  assert.equal(state.newGame, "find");
  assert.ok(T.fresh(state, "sums"));
  T.opening(state, "sums", "choose", 17);
  assert.equal(state.newGame, "choose");
  assert.equal(state.skills.sums.placement, null);
  const run = T.start(state, "sums", "sums");
  assert.equal(run.initial, 17);
  assert.equal(run.placement, undefined);
  assert.equal(T.fresh(state, "sums"), false);
  while (run.answers.length < 5) T.assess(state, run, T.context(run, t), true, 5);
  const result = T.record(state, "sums", day);
  assert.ok(result.rankDelta > 0 && result.rankDelta <= 3);
  assert.equal(result.placement, undefined);
  assert.equal(state.newGame, "choose");
  T.opening(state, "trail", "find");
  assert.equal(state.newGame, "find");
  assert.equal(T.start(state, "trail", "trail").placement.step, 8);
}

// Practice leaves the level and an unfinished placement alone.
{
  const state = T.profile("en");
  T.opening(state, "words", "choose", 6);
  T.opening(state, "words", "find");
  const before = clone(state.skills.words);
  const run = T.start(state, "words", "words", 20);
  assert.equal(run.placement, undefined);
  while (run.answers.length < rounds("words")) T.assess(state, run, T.context(run, t), true, 5);
  T.record(state, "words", day);
  assert.deepEqual(clone(state.skills.words), before);
  assert.equal(T.start(state, "words", "words").placement.level, 6);
}

// A daily session continues an unfinished placement.
{
  const state = T.profile("en");
  T.daily(state, day);
  const id = state.trek.legs[0];
  T.opening(state, id, "find");
  const run = T.start(state, "daily", id);
  assert.ok(run.placement);
  assert.equal(T.start(state, "daily", id), run);
}

// A 1.0.0 profile restores unchanged with the new fields defaulted.
{
  const old = T.profile("sk");
  old.contentVersion = "2.3";
  delete old.newGame;
  delete old.mic;
  delete old.sing;
  delete old.onScreen;
  const run = T.start(old, "lake", "lake");
  T.assess(old, run, T.context(run, t), false, 5);
  for (const s of Object.values(old.skills)) delete s.placement;
  old.skills.crew.rating = 3;
  old.skills.orbit.rating = 7;
  const restored = T.restore(clone(old));
  assert.equal(restored.newGame, "find");
  assert.equal(restored.contentVersion, "2.6");
  // 2.5 adds the microphone switch and the singing choice, both off; 2.6 the set on screen, none.
  assert.equal(restored.mic, false);
  assert.equal(restored.sing, false);
  assert.equal(restored.onScreen, null);
  delete restored.mic;
  delete restored.sing;
  delete restored.onScreen;
  for (const s of Object.values(restored.skills)) assert.equal(s.placement, null);
  assert.equal(restored.active.lake.placement, undefined);
  assert.equal(restored.skills.crew.rating, 1);
  assert.equal(restored.skills.orbit.rating, 7);
  for (const s of Object.values(restored.skills)) delete s.placement;
  delete restored.newGame;
  restored.contentVersion = "2.3";
  restored.skills.crew.rating = 3;
  assert.deepEqual(clone(restored), clone(old));
  // From this version a chosen level 3 is kept, also before the first set.
  const current = T.profile("en");
  T.opening(current, "crew", "choose", 3);
  assert.equal(T.restore(clone(current)).skills.crew.rating, 3);
  // A damaged placement is dropped instead of refusing the whole save.
  const damaged = clone(current);
  damaged.skills.crew.placement = { level: 40, step: 8, sets: 0 };
  assert.equal(T.restore(damaged).skills.crew.placement, null);
  // The set on screen is kept by its slot; anything else is dropped and the page starts on the home.
  for (const [value, kept] of [["daily", "daily"], ["lake", "lake"], ["ghost", null], [3, null], [undefined, null]])
    assert.equal(T.restore({ ...clone(current), onScreen: value }).onScreen, kept, String(value));
}

// Run one tap of the interface up to the moment its set would start, and report how the
// game was set up then: the staircase, the level and the remembered pick for new games.
function startOf(window, tap) {
  const stop = new Error("the set starts here");
  let seen = null;
  window.PipTraining.start = (state, key, id) => {
    const s = state.skills[id];
    seen = { id, key, placement: clone(s.placement), rating: s.rating, newGame: state.newGame };
    throw stop;
  };
  assert.throws(tap, (error) => error === stop);
  return seen;
}

// A game never played that starts without its sheet, from a daily session or from Next game
// on a result, always searches for its level from 1, also when the last pick was Choose a
// level. That pick stays remembered: it only preselects the option in a new game's sheet,
// where Play starts the way the sheet shows.
for (const language of ["en", "sk", "cs"]) {
  const saved = T.profile(language);
  Object.assign(saved, { guides: false, guided: [] });
  T.opening(saved, "parcel", "choose", 12);
  T.start(saved, "parcel", "parcel");
  assert.equal(saved.newGame, "choose");
  saved.trek = { legs: ["sums", "lake", "words"], day: T.today(), results: [] };
  for (const [action, id, key] of [
    ["playdaily", "sums", "daily"],
    ["follow-lake-0", "lake", "lake"],
  ]) {
    const { tap, window } = await page(language, true, clone(saved));
    const seen = startOf(window, () => tap(action));
    assert.deepEqual(
      seen,
      { id, key, placement: { level: 1, step: 8, sets: 0 }, rating: 1, newGame: "choose" },
      action,
    );
  }
  const { tap, window, sheet } = await page(language, true, clone(saved));
  tap("game-words");
  assert.match(sheet.innerHTML, /data-action="pick-choose" aria-pressed="true"/);
  assert.match(sheet.innerHTML, /data-action="pick-find" aria-pressed="false"/);
  const chosen = startOf(window, () => tap("begin"));
  assert.deepEqual(chosen, { id: "words", key: "words", placement: null, rating: 1, newGame: "choose" });
  // An unfinished set opens its sheet from Next game and goes on as it was saved.
  const resumed = await page(language, true, clone(saved));
  resumed.tap("follow-parcel-0");
  assert.ok(resumed.sheet.open);
  const again = startOf(resumed.window, () => resumed.tap("begin"));
  assert.deepEqual(again, { id: "parcel", key: "parcel", placement: null, rating: 12, newGame: "choose" });
}

// The game sheet offers the two starts for a new game, Change my level for a played one.
const words = {
  en: ["Find my level", "Choose a level", "Change my level", "Finding your level"],
  sk: ["Zistiť moju úroveň", "Vybrať úroveň", "Zmeniť úroveň", "Hľadanie úrovne"],
  cs: ["Zjistit mou úroveň", "Vybrat úroveň", "Změnit úroveň", "Hledání úrovně"],
};
for (const [language, [find, choose, change, finding]] of Object.entries(words)) {
  const state = T.profile(language);
  const run = T.start(state, "lake", "lake");
  while (run.answers.length < 5) T.assess(state, run, T.context(run, t), true, 5);
  T.record(state, "lake", day);
  T.opening(state, "parcel", "find");
  const next = T.start(state, "parcel", "parcel");
  while (next.answers.length < 3) T.assess(state, next, T.context(next, t), true, 5);
  T.record(state, "parcel", day);
  assert.ok(state.skills.parcel.placement);
  const { sheet, tap } = await page(language, true, clone(state));
  tap("game-sums");
  assert.ok(sheet.innerHTML.includes(find), language);
  assert.ok(sheet.innerHTML.includes(choose), language);
  assert.match(sheet.innerHTML, /data-action="pick-find" aria-pressed="true"/);
  assert.match(sheet.innerHTML, /id="start-level"[^>]*aria-label="[^"]+"[^>]*value="1"/);
  assert.ok(!sheet.innerHTML.includes(change));
  tap("game-lake");
  assert.ok(sheet.innerHTML.includes(change), language);
  assert.ok(!sheet.innerHTML.includes('data-action="pick-find" aria-pressed="true"'));
  tap("game-parcel");
  assert.ok(sheet.innerHTML.includes(finding), language);
  assert.ok(sheet.innerHTML.includes(change), language);
  tap("levels");
  assert.ok(sheet.innerHTML.includes(find), language);
}
console.log(
  "Passed placement for all 44 games in",
  sets,
  "sets: staircase, N-Back sets, saves, 1.0.0 profiles, chosen levels, practice and new games started without their sheet.",
);
