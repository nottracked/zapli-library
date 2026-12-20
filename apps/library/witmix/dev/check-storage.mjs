import assert from "node:assert/strict";
import { gameModules, ui } from "./page.mjs";

const window = gameModules();
const { PipTraining: T, PipPerformance: P } = window;
const clone = (data) => JSON.parse(JSON.stringify(data));
const slots = new Map();
let failAt = null;
const kv = {
  get: async (k) => clone(slots.get(k) ?? null),
  set: async (k, v) => {
    if (k === failAt) throw new Error("Write interrupted");
    assert.ok(Buffer.byteLength(JSON.stringify(v)) < 1048576);
    slots.set(k, clone(v));
  },
};

const key = ui.match(/const storageKey = "([^"]+)";/)[1],
  store = P.storage(kv, key);
const state = T.profile("en");
assert.equal(await store.read(), null);
await store.write(JSON.stringify(state));
assert.deepEqual(clone(await store.read()), clone(state));
assert.equal(slots.size, 1);
// Fill all 1,320 levels with twenty trend points and sixty-two days
// of rollups per game. Exercise the same writer the app uses.
for (const id of T.ids) {
  const s = state.skills[id];
  for (let i = 0; i < 62; i++)
    s.history[20454 + i] = {
      plays: 3,
      hits: 14,
      total: 15,
      seconds: 104.2,
      rankDelta: 1,
      paceSum: 1225,
      paced: 14,
      records: 1,
    };
  for (let level = 1; level <= 30; level++) {
    for (let j = 0; j < 20; j++) {
      const run = {
        id,
        answers: Array.from({ length: 5 }, (_, i) => ({
          r: level,
          ok: true,
          performance: {
            eligible: true,
            metric: P.metric(id),
            value: id === "notes" ? 240 : 10 + i,
            answerMs: 10000 + i * 1000,
          },
        })),
      };
      P.record(state, run, 20455 + j);
    }
  }
}
// An unfinished search for a level, between sets and inside a set, is part of the save.
T.opening(state, "parcel", "find");
T.opening(state, "lake", "find");
const search = T.start(state, "lake", "lake");
T.assess(
  state,
  search,
  T.context(search, (en) => en),
  true,
  5,
);
// Every game at its largest: as many remembered items as the game keeps, copied into each
// saved question and into an unfinished set that missed every round.
function remembered(id) {
  const scratch = T.profile("en");
  const run = T.start(scratch, id, id);
  const ctx = T.context(run, (en) => en);
  for (let i = 0; i < 150; i++) ctx.seen.add("story-5-" + String(i).padStart(14, "0"));
  T.assess(scratch, run, ctx, true, 5);
  return run.seen;
}
for (const id of T.ids) {
  const seen = remembered(id);
  const miss = (round) => ({ seed: 2147483646, rank: 30, round, seen, language: "en", stepped: true, entryHelp: true });
  const s = state.skills[id];
  s.seen = seen;
  s.review = Array.from({ length: 5 }, (_, i) => miss(i));
  s.scheduled = Array.from({ length: 20 }, (_, i) => ({ ...miss(i), stage: 3, due: 20500 + i }));
  const run = T.start(state, id, id);
  run.seen = seen;
  run.misses = Array.from({ length: window.PipGames[id].rounds }, (_, i) => miss(i));
}
const raw = JSON.stringify(state);
assert.ok(Buffer.byteLength(raw) > 1048576);
// The profile is written after every answer. With 30 remembered items a game (60 in the
// word grid) the largest one stays near 2.3 MB, split into keys under the 1 MiB limit.
assert.ok(Buffer.byteLength(raw) < 2400000, "the largest profile grew to " + Buffer.byteLength(raw) + " bytes");
await store.write(raw);
assert.deepEqual(clone(await P.storage(kv, key).read()), clone(state));
const reread = clone(await P.storage(kv, key).read());
assert.equal(reread.skills.parcel.placement.step, 8);
assert.equal(reread.active.lake.placement.level, 9);
const saved = clone(state);
state.skills.lake.records[5].hits = 765;
for (const failure of [key + ".history.0.2", key]) {
  failAt = failure;
  await assert.rejects(store.write(JSON.stringify(state)), /interrupted/);
  assert.deepEqual(clone(await P.storage(kv, key).read()), saved);
}
failAt = null;
await store.write(JSON.stringify(state));
assert.deepEqual(clone(await P.storage(kv, key).read()), clone(state));
console.log("Passed", Buffer.byteLength(raw), "byte profile, per-key limit, reload and two failed saves.");
