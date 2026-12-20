import assert from "node:assert/strict";
import { gameModules } from "./page.mjs";

const { PipTraining: T, PipGames: games } = gameModules();
assert.equal(T.ids.length, 44);
assert.deepEqual(Object.keys(games).sort(), [...T.ids].sort());
const languages = ["en", "sk", "cs"];
let rounds = 0;
for (const [i, language] of languages.entries()) {
  const t = (...labels) => labels[i];
  const day = T.today(new Date(2026, 11, 15));
  const session = T.profile(language);
  T.daily(session, day);
  assert.equal(new Set(session.trek.legs).size, 3);
  assert.equal(JSON.stringify(T.restore(JSON.parse(JSON.stringify(session))).trek), JSON.stringify(session.trek));
  for (const id of T.ids) {
    const game = games[id];
    assert.ok(t(...game.title), id + " " + language);
    for (const start of [1, 14, 30]) {
      const finishes = new Set();
      for (let miss = 0; miss < game.rounds; miss++) {
        const state = T.profile(language);
        state.relaxed = true;
        state.skills[id].rating = start;
        const run = T.start(state, id, id, 0);
        while (run.answers.length < game.rounds) {
          const ctx = T.context(run, t);
          T.assess(state, run, ctx, ctx.round !== miss, 5);
          rounds++;
        }
        const result = T.record(state, id, day);
        assert.equal(result.speed, null);
        // An adaptive set moves the level by 3 at most. Placement moves further.
        assert.ok(Math.abs(result.rankDelta) <= 3);
        assert.equal(result.placement, undefined);
        finishes.add(state.skills[id].rating);
      }
      // Moving the missed answer around must not change the final rating.
      assert.equal(finishes.size, 1, id);
    }
    // A placement set is rated the same way but may cross most of the scale.
    const state = T.profile(language);
    T.opening(state, id, "find");
    const run = T.start(state, id, id, 0);
    while (run.answers.length < game.rounds) {
      const ctx = T.context(run, t);
      T.assess(state, run, ctx, true, 5);
      rounds++;
    }
    const result = T.record(state, id, day);
    assert.ok(result.rankDelta > 3 && result.rank <= 30, id);
    assert.equal(result.rankDelta, result.rank - result.initial);
    assert.equal(state.skills[id].plays, 1);
  }
}
console.log(
  "Passed",
  rounds,
  "training rounds across all 44 games, three languages, three starting ratings and placement.",
);
